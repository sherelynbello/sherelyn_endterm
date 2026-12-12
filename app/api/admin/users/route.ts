import { NextResponse } from "next/server";
import { withIdempotency } from "@/lib/idempotency";
import {
  EMAIL_REGEX,
  getAdminOverviewPayload,
  getMemberByEmail,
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
}

export async function PATCH(request: Request) {
  const parsed = await readJsonBody<UpdateMemberPayload>(request);
  if ("error" in parsed) {
    return NextResponse.json({ error: parsed.error }, { status: 400 });
  }

  return withIdempotency(
    request,
    "admin:user:update",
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

      if (typeof parsed.data.deactivated === "boolean") {
        await setMemberDeactivation(email, parsed.data.deactivated);
        updates.push(
          parsed.data.deactivated ? "deactivated" : "reactivated"
        );
      }

      if (parsed.data.memberRole) {
        if (!MEMBER_ROLES.includes(parsed.data.memberRole)) {
          return { status: 400, body: { error: "Invalid member role." } };
        }
        await updateMemberRole(email, parsed.data.memberRole);
        updates.push(`role set to ${parsed.data.memberRole}`);
      }

      if (updates.length === 0) {
        return {
          status: 400,
          body: { error: "No valid member updates provided." },
        };
      }

      await recordAuditLog({
        actorName: "Equipment Admin",
        actorEmail: "admin@jdjs.edu",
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
