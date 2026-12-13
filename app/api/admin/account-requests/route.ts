import { NextResponse } from "next/server";
import { withIdempotency } from "@/lib/idempotency";
import {
  AccountRequestStatus,
  deleteMemberCascade,
  deletePendingRequestsByEmail,
  getAccountRequestById,
  getAdminOverviewPayload,
  recordAuditLog,
  setMemberDeactivation,
  updateAccountRequestStatus,
} from "@/lib/university-store";
import { readJsonBody } from "@/lib/request-helpers";

interface UpdateAccountRequestPayload {
  requestId?: string;
  status?: AccountRequestStatus;
  adminName?: string;
  adminEmail?: string;
}

export async function PATCH(request: Request) {
  const parsed = await readJsonBody<UpdateAccountRequestPayload>(request);
  if ("error" in parsed) {
    return NextResponse.json({ error: parsed.error }, { status: 400 });
  }

  return withIdempotency(
    request,
    "admin:account-request:update",
    parsed.rawBody,
    async () => {
      const requestId = (parsed.data.requestId ?? "").trim();
      const nextStatus = parsed.data.status;

      if (
        !requestId ||
        (nextStatus !== "Approved" && nextStatus !== "Declined")
      ) {
        return {
          status: 400,
          body: { error: "Valid requestId and status (Approved or Declined) are required." },
        };
      }

      const reqItem = await getAccountRequestById(requestId);
      if (!reqItem) {
        return { status: 404, body: { error: "Account request not found." } };
      }

      if (reqItem.status !== "Pending") {
        return {
          status: 200,
          body: {
            message: `Request ${reqItem.requestCode} is already ${reqItem.status}.`,
            ...(await getAdminOverviewPayload()),
          },
        };
      }

      const adminName = (parsed.data.adminName ?? "").trim() || "Equipment Admin";
      const adminEmail = (parsed.data.adminEmail ?? "").trim() || "admin@jdjs.edu";

      await updateAccountRequestStatus(reqItem.id, nextStatus);

      if (nextStatus === "Approved") {
        if (reqItem.action === "delete") {
          await deleteMemberCascade(reqItem.email);
          await recordAuditLog({
            actorName: adminName,
            actorEmail: adminEmail,
            actorRole: "Admin",
            category: "Account",
            action: "Account Deletion Approved",
            target: `${reqItem.requestCode} · ${reqItem.fullName}`,
            details: `Permanently deleted account (${reqItem.email}).`,
          });
          return {
            status: 200,
            body: {
              message: `Approved deletion request ${reqItem.requestCode}: permanently deleted ${reqItem.fullName}'s account.`,
              ...(await getAdminOverviewPayload()),
            },
          };
        }

        await setMemberDeactivation(
          reqItem.email,
          true,
          reqItem.reasons,
          reqItem.reasonNote
        );
        await deletePendingRequestsByEmail(reqItem.email);

        await recordAuditLog({
          actorName: adminName,
          actorEmail: adminEmail,
          actorRole: "Admin",
          category: "Account",
          action: "Account Deactivation Approved",
          target: `${reqItem.requestCode} · ${reqItem.fullName}`,
          details: `Deactivated account (${reqItem.email}).`,
        });

        return {
          status: 200,
          body: {
            message: `Approved deactivation request ${reqItem.requestCode}: ${reqItem.fullName}'s account is now deactivated.`,
            ...(await getAdminOverviewPayload()),
          },
        };
      }

      await recordAuditLog({
        actorName: adminName,
        actorEmail: adminEmail,
        actorRole: "Admin",
        category: "Account",
        action: `Account ${
          reqItem.action === "delete" ? "Deletion" : "Deactivation"
        } Declined`,
        target: `${reqItem.requestCode} · ${reqItem.fullName}`,
        details: `Declined ${reqItem.action} request for ${reqItem.email}.`,
      });

      return {
        status: 200,
        body: {
          message: `Declined ${reqItem.action} request ${reqItem.requestCode}.`,
          ...(await getAdminOverviewPayload()),
        },
      };
    }
  );
}
