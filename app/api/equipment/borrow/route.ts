import { NextResponse } from "next/server";
import { withIdempotency } from "@/lib/idempotency";
import {
  createRequest,
  deleteRequest,
  EMAIL_REGEX,
  getEquipmentById,
  getMemberByEmail,
  getRequestAttachment,
  getRequestById,
  hasPendingAccountRequest,
  listEquipment,
  listRequests,
  listFacilityBookings,
  normalizeEmail,
  recordAuditLog,
  RequestType,
} from "@/lib/university-store";
import { checkRateLimit } from "@/lib/rate-limit";
import { readJsonBody } from "@/lib/request-helpers";

interface CreateRequestPayload {
  email?: string;
  borrowerName?: string;
  equipmentId?: string;
  type?: RequestType;
  reason?: string;
  letterFileName?: string;
  letterFileUrl?: string;
  startDate?: string;
  dueDate?: string;
  pickupTime?: string;
  dueTime?: string;
}

interface CancelRequestPayload {
  email?: string;
  requestId?: string;
}

async function getUserPayload(email: string) {
  const [equipment, userRequests, bookings] = await Promise.all([
    listEquipment(),
    listRequests(email),
    listFacilityBookings(),
  ]);

  const sortedEquipment = equipment;

  const facilityReservations: Record<
    string,
    { startDate: string; dueDate: string; dueTime?: string }
  > = {};
  const facilityBookings: Record<
    string,
    Array<{
      id: string;
      startDate: string;
      dueDate: string;
      pickupTime?: string;
      dueTime?: string;
      status: "Pending" | "Approved";
      type: RequestType;
    }>
  > = {};

  for (const r of bookings) {
    if (!facilityBookings[r.equipmentId]) {
      facilityBookings[r.equipmentId] = [];
    }
    facilityBookings[r.equipmentId].push({
      id: r.id,
      startDate: r.startDate,
      dueDate: r.dueDate,
      pickupTime: r.pickupTime,
      dueTime: r.dueTime,
      status: r.status,
      type: r.type,
    });
    if (r.status === "Approved") {
      const existing = facilityReservations[r.equipmentId];
      if (!existing || r.dueDate > existing.dueDate) {
        facilityReservations[r.equipmentId] = {
          startDate: r.startDate,
          dueDate: r.dueDate,
          dueTime: r.dueTime,
        };
      }
    }
  }

  return {
    equipment: sortedEquipment,
    requests: userRequests,
    facilityReservations,
    facilityBookings,
  };
}

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const email = normalizeEmail(searchParams.get("email") ?? "");
  const attachmentId = (searchParams.get("attachmentId") ?? "").trim();
  if (attachmentId) {
    const req = await getRequestById(attachmentId);
    if (!req || (email && normalizeEmail(req.email) !== email)) {
      return NextResponse.json({ error: "Request not found." }, { status: 404 });
    }
    const attachment = await getRequestAttachment(attachmentId);
    return NextResponse.json({ attachment: attachment ?? {} });
  }
  return NextResponse.json(await getUserPayload(email));
}

export async function POST(request: Request) {
  const limited = checkRateLimit(request, "equipment:borrow:post", 6, 15_000);
  if (limited) return limited;

  const parsed = await readJsonBody<CreateRequestPayload>(request);
  if ("error" in parsed) {
    return NextResponse.json({ error: parsed.error }, { status: 400 });
  }

  return withIdempotency(
    request,
    "equipment:request:create",
    parsed.rawBody,
    async () => {
      const email = normalizeEmail(parsed.data.email ?? "");
      const borrowerName = (parsed.data.borrowerName ?? "").trim();
      const equipmentId = (parsed.data.equipmentId ?? "").trim();
      const type = parsed.data.type;
      const reason = (parsed.data.reason ?? "").trim();
      const letterFileName = (parsed.data.letterFileName ?? "").trim();
      const letterFileUrl = (parsed.data.letterFileUrl ?? "").trim();
      const startDate = (parsed.data.startDate ?? "").trim();
      const dueDate = (parsed.data.dueDate ?? "").trim();
      const pickupTime = (parsed.data.pickupTime ?? "").trim();
      const dueTime = (parsed.data.dueTime ?? "").trim();

      if (!EMAIL_REGEX.test(email) || borrowerName.length < 2) {
        return {
          status: 400,
          body: { error: "Valid borrower name and email address are required." },
        };
      }

      if (
        !equipmentId ||
        (type !== "Borrow" && type !== "Reserve" && type !== "Request")
      ) {
        return {
          status: 400,
          body: { error: "Equipment selection and request type are required." },
        };
      }

      if (!letterFileName || !letterFileUrl) {
        return {
          status: 400,
          body: { error: "Please attach your borrowing/request letter file." },
        };
      }

      if (!letterFileUrl.startsWith("data:") || letterFileUrl.length > 3_500_000) {
        return {
          status: 400,
          body: { error: "Attached letter must be a valid file under 2 MB." },
        };
      }

      if (!startDate || !dueDate) {
        return {
          status: 400,
          body: {
            error:
              type === "Request"
                ? "Facility start date and end date are required."
                : "Borrow/pickup date and return/due date are required.",
          },
        };
      }

      const now = new Date();
      const todayIso = `${now.getFullYear()}-${String(
        now.getMonth() + 1
      ).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
      const nowMins = now.getHours() * 60 + now.getMinutes();

      if (startDate < todayIso) {
        return {
          status: 400,
          body: { error: "Start / request date cannot be in the past." },
        };
      }

      if (dueDate < startDate) {
        return {
          status: 400,
          body: {
            error:
              type === "Request"
                ? "End date cannot be earlier than the start date."
                : "Return / due date cannot be earlier than the borrow / pickup date.",
          },
        };
      }

      if (!pickupTime || !dueTime) {
        return {
          status: 400,
          body: {
            error:
              type === "Request"
                ? "Start time and end time are required for facility requests."
                : type === "Reserve"
                ? "Pickup time and return / due time are required for reservations."
                : "Borrow time and return / due time are required.",
          },
        };
      }

      const timeRegex = /^([01]\d|2[0-3]):([0-5]\d)$/;
      const startMatch = pickupTime.match(timeRegex);
      const dueMatch = dueTime.match(timeRegex);
      if (!startMatch || !dueMatch) {
        return {
          status: 400,
          body: { error: "Please enter valid start and end times." },
        };
      }

      const pickupMins = Number(startMatch[1]) * 60 + Number(startMatch[2]);
      const dueMins = Number(dueMatch[1]) * 60 + Number(dueMatch[2]);

      if (startDate === todayIso && pickupMins + 2 < nowMins) {
        return {
          status: 400,
          body: {
            error:
              type === "Request"
                ? "Facility start time cannot be in the past. Please choose a present or upcoming time."
                : "Borrow / pickup time cannot be in the past. Please choose a present or upcoming time.",
          },
        };
      }

      if (dueDate === todayIso && dueMins <= nowMins) {
        return {
          status: 400,
          body: {
            error:
              type === "Request"
                ? "Facility end time must be a present or future time, not in the past."
                : "Return / due time must be a present or future time, not in the past.",
          },
        };
      }

      if (dueDate === startDate && dueMins <= pickupMins) {
        return {
          status: 400,
          body: {
            error:
              type === "Request"
                ? "Facility end time must be later than the start time."
                : "Return / due time must be later than the borrow / pickup time.",
          },
        };
      }

      const member = await getMemberByEmail(email);
      if (!member) {
        return { status: 404, body: { error: "Account not found." } };
      }
      if (member.deactivated) {
        return {
          status: 403,
          body: {
            error:
              "This account has been deactivated. Contact the administrator to reactivate.",
          },
        };
      }

      if (await hasPendingAccountRequest(email)) {
        return {
          status: 403,
          body: {
            error:
              "New borrowing is paused while your account deactivation or deletion request is pending admin review.",
          },
        };
      }

      const item = await getEquipmentById(equipmentId);
      if (!item) {
        return { status: 404, body: { error: "Equipment item not found." } };
      }

      if (
        item.condition === "Under Maintenance" ||
        item.condition === "Needs Repair"
      ) {
        return {
          status: 409,
          body: {
            error:
              item.condition === "Needs Repair"
                ? `"${item.name}" is currently marked Needs Repair and cannot be borrowed or requested.`
                : `"${item.name}" is currently under maintenance and cannot be borrowed or requested.`,
          },
        };
      }

      const allRequests = await listRequests();
      if (item.category === "Campus Facilities") {
        const hasActiveApprovedBooking = allRequests.some(
          (r) => r.equipmentId === equipmentId && r.status === "Approved"
        );
        if (item.availableUnits <= 0 && !hasActiveApprovedBooking) {
          return {
            status: 409,
            body: {
              error: `"${item.name}" is currently marked unavailable.`,
            },
          };
        }
        const conflict = allRequests.find(
          (r) =>
            r.equipmentId === equipmentId &&
            (r.status === "Pending" || r.status === "Approved") &&
            r.startDate <= dueDate &&
            startDate <= r.dueDate
        );
        if (conflict) {
          return {
            status: 409,
            body: {
              error: `"${item.name}" is already ${
                conflict.status === "Approved" ? "borrowed" : "reserved"
              } from ${conflict.startDate} to ${conflict.dueDate}. Please choose other available dates.`,
            },
          };
        }
      } else if (item.availableUnits <= 0) {
        return {
          status: 409,
          body: { error: `No units of "${item.name}" are currently available.` },
        };
      }

      const reqItem = await createRequest({
        borrowerName,
        email,
        memberId: member.id,
        equipmentId: item.id,
        equipmentName: item.name,
        category: item.category,
        storageLocation: item.storageLocation,
        type,
        reason: reason || undefined,
        letterFileName,
        letterFileUrl,
        startDate,
        dueDate,
        pickupTime: pickupTime || undefined,
        dueTime: dueTime || undefined,
      });

      await recordAuditLog({
        actorName: reqItem.borrowerName,
        actorEmail: reqItem.email,
        actorRole: "Member",
        category: "Borrow",
        action:
          type === "Reserve"
            ? "Reserve Request Submitted"
            : type === "Request"
            ? "Facility Request Submitted"
            : "Borrow Request Submitted",
        target: `${reqItem.requestCode} · ${item.name}`,
        details: `${startDate} → ${dueDate}${
          reqItem.reason ? ` — "${reqItem.reason}"` : ""
        }`,
      });

      return {
        status: 201,
        body: {
          message: `${
            type === "Reserve"
              ? "Reservation"
              : type === "Request"
              ? "Facility"
              : "Borrow"
          } request submitted for "${item.name}".`,
          request: reqItem,
          ...(await getUserPayload(email)),
        },
      };
    }
  );
}

export async function DELETE(request: Request) {
  const limited = checkRateLimit(request, "equipment:borrow:delete", 6, 15_000);
  if (limited) return limited;

  const parsed = await readJsonBody<CancelRequestPayload>(request);
  if ("error" in parsed) {
    return NextResponse.json({ error: parsed.error }, { status: 400 });
  }

  return withIdempotency(
    request,
    "equipment:request:cancel",
    parsed.rawBody,
    async () => {
      const email = normalizeEmail(parsed.data.email ?? "");
      const requestId = (parsed.data.requestId ?? "").trim();

      if (!EMAIL_REGEX.test(email) || !requestId) {
        return {
          status: 400,
          body: { error: "Email and requestId are required." },
        };
      }

      const existing = await getRequestById(requestId);
      if (!existing || existing.email !== email) {
        return {
          status: 200,
          body: {
            message: "Request already cancelled.",
            ...(await getUserPayload(email)),
          },
        };
      }

      if (existing.status !== "Pending") {
        return {
          status: 409,
          body: {
            error: "Only pending requests can be cancelled.",
            ...(await getUserPayload(email)),
          },
        };
      }

      await deleteRequest(requestId);

      await recordAuditLog({
        actorName: existing.borrowerName,
        actorEmail: existing.email,
        actorRole: "Member",
        category: "Borrow",
        action: "Request Cancelled",
        target: `${existing.requestCode} · ${existing.equipmentName}`,
        details: `Member cancelled ${existing.type.toLowerCase()} request.`,
      });

      return {
        status: 200,
        body: {
          message: `Cancelled ${existing.type.toLowerCase()} request for "${existing.equipmentName}".`,
          ...(await getUserPayload(email)),
        },
      };
    }
  );
}
