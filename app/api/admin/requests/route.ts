import { NextRequest, NextResponse } from "next/server";
import { requireEquipmentAdmin } from "@/lib/admin-session";
import { withIdempotency } from "@/lib/idempotency";
import {
  adjustEquipmentUnits,
  getAdminOverviewPayload,
  getEquipmentById,
  getRequestAttachment,
  getRequestById,
  listRequests,
  recordAuditLog,
  RequestStatus,
  syncFacilityUnits,
  updateRequest,
} from "@/lib/university-store";
import { readJsonBody } from "@/lib/request-helpers";

interface UpdateRequestStatusPayload {
  requestId?: string;
  status?: RequestStatus;
  signedLetterFileName?: string;
  signedLetterFileUrl?: string;
  adminSignatureUrl?: string;
  declineReason?: string;
}

const VALID_STATUSES: RequestStatus[] = [
  "Pending",
  "Approved",
  "Declined",
  "Returned",
];

export async function GET(request: NextRequest) {
  const session = await requireEquipmentAdmin(request);
  if (session.error) return session.error;
  const attachmentId = (
    request.nextUrl.searchParams.get("attachmentId") ?? ""
  ).trim();
  if (!attachmentId) {
    return NextResponse.json(
      { error: "attachmentId is required." },
      { status: 400 }
    );
  }
  const attachment = await getRequestAttachment(attachmentId);
  if (!attachment) {
    return NextResponse.json({ error: "Request not found." }, { status: 404 });
  }
  return NextResponse.json({ attachment });
}

export async function PATCH(request: NextRequest) {
  const session = await requireEquipmentAdmin(request);
  if (session.error) return session.error;

  const parsed = await readJsonBody<UpdateRequestStatusPayload>(request);
  if ("error" in parsed) {
    return NextResponse.json({ error: parsed.error }, { status: 400 });
  }

  return withIdempotency(
    request,
    `admin:request:update:${session.admin.id}`,
    parsed.rawBody,
    async () => {
      try {
      const requestId = (parsed.data.requestId ?? "").trim();
      const nextStatus = parsed.data.status;
      const signedLetterFileName = (
        parsed.data.signedLetterFileName ?? ""
      ).trim();
      const signedLetterFileUrl = (
        parsed.data.signedLetterFileUrl ?? ""
      ).trim();
      const adminSignatureUrl = (
        parsed.data.adminSignatureUrl ?? ""
      ).trim();
      const approvedBy = session.admin.fullName;
      const adminEmail = session.admin.email;
      const declineReason = (parsed.data.declineReason ?? "").trim();

      if (!requestId || !nextStatus || !VALID_STATUSES.includes(nextStatus)) {
        return {
          status: 400,
          body: { error: "Valid requestId and target status are required." },
        };
      }

      if (nextStatus === "Declined" && declineReason.length < 3) {
        return {
          status: 400,
          body: {
            error: "Please state a reason before declining this request.",
          },
        };
      }

      const reqItem = await getRequestById(requestId);
      if (!reqItem) {
        return { status: 404, body: { error: "Request not found." } };
      }

      const prevStatus = reqItem.status;
      const hasSignedUpload = Boolean(signedLetterFileName && signedLetterFileUrl);
      const hasSignatureOverlay = Boolean(adminSignatureUrl);
      if (prevStatus === nextStatus && !hasSignedUpload && !hasSignatureOverlay) {
        return {
          status: 200,
          body: {
            message: `Request ${reqItem.requestCode} is already ${nextStatus}.`,
            ...(await getAdminOverviewPayload()),
          },
        };
      }

      const item = await getEquipmentById(reqItem.equipmentId);
      const isFacility = item?.category === "Campus Facilities";
      let unitDeltaApplied = 0;

      if (item && prevStatus !== nextStatus) {
        if (prevStatus !== "Approved" && nextStatus === "Approved") {
          if (isFacility) {
            const allRequests = await listRequests();
            const overlap = allRequests.find(
              (r) =>
                r.id !== reqItem.id &&
                r.equipmentId === reqItem.equipmentId &&
                r.status === "Approved" &&
                r.startDate <= reqItem.dueDate &&
                reqItem.startDate <= r.dueDate
            );
            if (overlap) {
              return {
                status: 409,
                body: {
                  error: `Cannot approve ${reqItem.requestCode}: "${item.name}" is already booked from ${overlap.startDate} to ${overlap.dueDate}.`,
                },
              };
            }
          } else if (item.availableUnits <= 0) {
            return {
              status: 409,
              body: {
                error: `Cannot approve ${reqItem.requestCode}: no units of "${item.name}" are currently available.`,
              },
            };
          }
          if (!isFacility) {
            await adjustEquipmentUnits(item.id, -1);
            unitDeltaApplied = -1;
          }
        } else if (prevStatus === "Approved" && nextStatus !== "Approved") {
          if (!isFacility) {
            await adjustEquipmentUnits(item.id, 1);
            unitDeltaApplied = 1;
          }
        }
      }

      const updateFields: Parameters<typeof updateRequest>[1] = {
        status: nextStatus,
      };
      if (nextStatus === "Approved" && !reqItem.approvedAt) {
        updateFields.approved_at = new Date().toISOString();
        updateFields.approved_by_name = approvedBy;
      }
      if (hasSignedUpload) {
        updateFields.signed_letter_file_name = signedLetterFileName;
        updateFields.signed_letter_file_url = signedLetterFileUrl;
      }
      if (hasSignatureOverlay) {
        updateFields.admin_signature_url = adminSignatureUrl;
      }
      if (nextStatus === "Declined" && declineReason) {
        updateFields.decline_reason = declineReason;
      }

      try {
        await updateRequest(reqItem.id, updateFields);
        if (item && isFacility && prevStatus !== nextStatus) {
          await syncFacilityUnits(item.id);
        }
      } catch (stepErr) {
        if (item && unitDeltaApplied !== 0) {
          await adjustEquipmentUnits(item.id, -unitDeltaApplied).catch(() => {});
        }
        throw stepErr;
      }

      await recordAuditLog({
        actorName: approvedBy,
        actorEmail: adminEmail,
        actorRole: "Admin",
        category: "Borrow",
        action:
          nextStatus === "Returned"
            ? "Item Returned"
            : `Request ${nextStatus}`,
        target: `${reqItem.requestCode} · ${reqItem.equipmentName}`,
        details: `${reqItem.borrowerName} (${reqItem.email}) status changed from ${prevStatus} to ${nextStatus}.${
          nextStatus === "Declined" && declineReason
            ? ` Reason: "${declineReason}".`
            : ""
        }`,
      });

      return {
        status: 200,
        body: {
          message: `Request ${reqItem.requestCode} updated to ${nextStatus}.`,
          ...(await getAdminOverviewPayload()),
        },
      };
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : "Unable to update request.";
        return {
          status: 500,
          body: { error: msg },
        };
      }
    }
  );
}
