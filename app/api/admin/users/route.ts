import { NextRequest, NextResponse } from "next/server";
import { requireEquipmentAdmin } from "@/lib/admin-session";
import { withIdempotency } from "@/lib/idempotency";
import {
  deletePendingRequestsByEmail,
  EMAIL_REGEX,
  getAdminOverviewPayload,
  getMemberByEmail,
  getMemberIdCardByEmail,
  MEMBER_ROLES,
  MemberRole,
  normalizeEmail,
  recordAuditLog,
  setMemberDeactivation,
  updateMemberRole,
} from "@/lib/university-store";
import { readJsonBody } from "@/lib/request-helpers";

interface UpdateMemberPayload {
  email?: string;
  deactivated?: boolean;
  memberRole?: MemberRole;
  deactivationReasons?: string[];
  deactivationNote?: string;
}

export async function GET(request: NextRequest) {
  const session = await requireEquipmentAdmin(request);
  if (session.error) return session.error;
  const email = (request.nextUrl.searchParams.get("email") ?? "").trim();
  if (!email) {
    return NextResponse.json(
      { error: "email is required." },
      { status: 400 }
    );
  }
  const idCardUrl = await getMemberIdCardByEmail(email);
  return NextResponse.json({ idCardUrl });
}

export async function PATCH(request: NextRequest) {
  const session = await requireEquipmentAdmin(request);
  if (session.error) return session.error;

  const parsed = await readJsonBody<UpdateMemberPayload>(request);
  if ("error" in parsed) {
    return NextResponse.json({ error: parsed.error }, { status: 400 });
  }

  return withIdempotency(
    request,
    `admin:user:update:${session.admin.id}`,
    parsed.rawBody,
    async () => {
      const email = normalizeEmail(parsed.data.email ?? "");
      if (!EMAIL_REGEX.test(email)) {
        return {
          status: 400,
          body: { error: "Valid member email is required." },
        };
      }

      const student = await getMemberByEmail(email);
      if (!student) {
        return { status: 404, body: { error: "Member account not found." } };
      }

      const updates: string[] = [];
      let deactivationUpdated = false;
      const prevDeactivated = Boolean(student.deactivated);
      const prevReasons = student.deactivationReasons;
      const prevNote = student.deactivationNote;

      try {
        if (typeof parsed.data.deactivated === "boolean") {
          const cleanReasons = Array.isArray(parsed.data.deactivationReasons)
            ? parsed.data.deactivationReasons
                .map((r) => String(r).trim())
                .filter(Boolean)
            : [];
          const cleanNote = (parsed.data.deactivationNote ?? "").trim();

          if (
            parsed.data.deactivated &&
            cleanReasons.length === 0 &&
            cleanNote.length === 0
          ) {
            return {
              status: 400,
              body: {
                error:
                  "Please select or enter at least one reason before deactivating this account.",
              },
            };
          }

          await setMemberDeactivation(
            email,
            parsed.data.deactivated,
            parsed.data.deactivated ? cleanReasons : undefined,
            parsed.data.deactivated ? cleanNote || undefined : undefined
          );
          deactivationUpdated = true;
          if (parsed.data.deactivated) {
            await deletePendingRequestsByEmail(email);
          }
          updates.push(
            parsed.data.deactivated
              ? `deactivated (${[...cleanReasons, cleanNote]
                  .filter(Boolean)
                  .join(" — ")})`
              : "reactivated"
          );
        }

        if (parsed.data.memberRole) {
          if (!MEMBER_ROLES.includes(parsed.data.memberRole)) {
            return { status: 400, body: { error: "Invalid member role." } };
          }
          await updateMemberRole(email, parsed.data.memberRole);
          updates.push(`role set to ${parsed.data.memberRole}`);
        }
      } catch (err) {
        if (deactivationUpdated) {
          await setMemberDeactivation(
            email,
            prevDeactivated,
            prevReasons,
            prevNote
          ).catch(() => {});
        }
        const msg =
          err instanceof Error
            ? err.message
            : "Transaction interrupted; member account was returned to its previous state.";
        return {
          status: 500,
          body: { error: msg },
        };
      }

      if (updates.length === 0) {
        return {
          status: 400,
          body: { error: "No valid member updates provided." },
        };
      }

      const adminName = session.admin.fullName;
      const adminEmail = session.admin.email;

      await recordAuditLog({
        actorName: adminName,
        actorEmail: adminEmail,
        actorRole: "Admin",
        category: "Account",
        action:
          typeof parsed.data.deactivated === "boolean"
            ? parsed.data.deactivated
              ? "Member Deactivated"
              : "Member Reactivated"
            : "Member Updated",
        target: `${student.fullName} (${student.email})`,
        details: `Admin updated account: ${updates.join(", ")}.`,
      });

      return {
        status: 200,
        body: {
          message: `Account ${student.fullName} (${updates.join(", ")}).`,
          ...(await getAdminOverviewPayload()),
        },
      };
    }
  );
}
