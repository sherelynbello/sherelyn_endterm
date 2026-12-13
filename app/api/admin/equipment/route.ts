import { NextRequest, NextResponse } from "next/server";
import { requireEquipmentAdmin } from "@/lib/admin-session";
import { withIdempotency } from "@/lib/idempotency";
import {
  createEquipmentItem,
  deleteEquipmentItem,
  EQUIPMENT_CATEGORIES,
  EquipmentCondition,
  getAdminOverviewPayload,
  getEquipmentById,
  listRequests,
  deleteRequestsByEquipment,
  recordAuditLog,
  updateEquipmentItem,
} from "@/lib/university-store";
import { readJsonBody } from "@/lib/request-helpers";

interface CreateEquipmentPayload {
  name?: string;
  brandModel?: string;
  serialCode?: string;
  category?: string;
  storageLocation?: string;
  condition?: EquipmentCondition;
  totalUnits?: number;
  availableUnits?: number;
  imageUrl?: string | null;
}

interface UpdateEquipmentPayload extends CreateEquipmentPayload {
  id?: string;
}

interface DeleteEquipmentPayload {
  id?: string;
}

const VALID_CONDITIONS: EquipmentCondition[] = [
  "Good",
  "Under Maintenance",
  "Needs Repair",
];

export async function POST(request: NextRequest) {
  const session = await requireEquipmentAdmin(request);
  if (session.error) return session.error;

  const parsed = await readJsonBody<CreateEquipmentPayload>(request);
  if ("error" in parsed) {
    return NextResponse.json({ error: parsed.error }, { status: 400 });
  }

  return withIdempotency(
    request,
    `admin:equipment:create:${session.admin.id}`,
    parsed.rawBody,
    async () => {
      const name = (parsed.data.name ?? "").trim();
      const brandModel = (parsed.data.brandModel ?? "").trim();
      const serialCode = (parsed.data.serialCode ?? "").trim().toUpperCase();
      const category = (parsed.data.category ?? "").trim();
      const storageLocation = (parsed.data.storageLocation ?? "").trim();
      const condition = parsed.data.condition ?? "Good";
      const totalUnits = Number(parsed.data.totalUnits ?? 1);
      const availableUnits = Number(
        parsed.data.availableUnits ?? parsed.data.totalUnits ?? 1
      );
      const imageUrl =
        typeof parsed.data.imageUrl === "string" && parsed.data.imageUrl.trim()
          ? parsed.data.imageUrl.trim()
          : undefined;

      if (name.length < 3 || brandModel.length < 2 || serialCode.length < 2) {
        return {
          status: 400,
          body: {
            error: "Equipment name, brand/model, and serial code are required.",
          },
        };
      }

      if (
        !EQUIPMENT_CATEGORIES.includes(
          category as (typeof EQUIPMENT_CATEGORIES)[number]
        )
      ) {
        return {
          status: 400,
          body: { error: "Select a valid equipment category." },
        };
      }

      if (storageLocation.length < 3) {
        return {
          status: 400,
          body: { error: "Storage location is required." },
        };
      }

      if (!VALID_CONDITIONS.includes(condition)) {
        return { status: 400, body: { error: "Invalid equipment condition." } };
      }

      if (!Number.isFinite(totalUnits) || totalUnits < 1) {
        return {
          status: 400,
          body: { error: "Total units must be at least 1." },
        };
      }

      if (
        !Number.isFinite(availableUnits) ||
        availableUnits < 0 ||
        availableUnits > totalUnits
      ) {
        return {
          status: 400,
          body: {
            error: "Available units must be between 0 and total units.",
          },
        };
      }

      await createEquipmentItem({
        name,
        brandModel,
        serialCode,
        category,
        storageLocation,
        condition,
        totalUnits: Math.floor(totalUnits),
        availableUnits: Math.floor(availableUnits),
        imageUrl,
      });

      const adminName = session.admin.fullName;
      const adminEmail = session.admin.email;
      const isFacility = category === "Campus Facilities";

      await recordAuditLog({
        actorName: adminName,
        actorEmail: adminEmail,
        actorRole: "Admin",
        category: "Inventory",
        action: isFacility ? "Facility Added" : "Equipment Added",
        target: `${serialCode} · ${name}`,
        details: `Added ${Math.floor(totalUnits)} unit(s) under ${category} (${condition}).`,
      });

      return {
        status: 201,
        body: {
          message: `Added "${name}" (${serialCode}) to ${
            isFacility ? "campus facilities" : "inventory"
          }.`,
          ...(await getAdminOverviewPayload()),
        },
      };
    }
  );
}

export async function PATCH(request: NextRequest) {
  const session = await requireEquipmentAdmin(request);
  if (session.error) return session.error;

  const parsed = await readJsonBody<UpdateEquipmentPayload>(request);
  if ("error" in parsed) {
    return NextResponse.json({ error: parsed.error }, { status: 400 });
  }

  return withIdempotency(
    request,
    `admin:equipment:update:${session.admin.id}`,
    parsed.rawBody,
    async () => {
      try {
      const id = (parsed.data.id ?? "").trim();
      if (!id) {
        return { status: 400, body: { error: "Equipment ID is required." } };
      }

      const existing = await getEquipmentById(id);
      if (!existing) {
        return { status: 404, body: { error: "Equipment item not found." } };
      }

      const name = (parsed.data.name ?? existing.name).trim();
      const brandModel = (parsed.data.brandModel ?? existing.brandModel).trim();
      const serialCode = (parsed.data.serialCode ?? existing.serialCode)
        .trim()
        .toUpperCase();
      const category = (parsed.data.category ?? existing.category).trim();
      const storageLocation = (
        parsed.data.storageLocation ?? existing.storageLocation
      ).trim();
      const condition = parsed.data.condition ?? existing.condition;
      const totalUnits = Number(parsed.data.totalUnits ?? existing.totalUnits);
      const availableUnits = Number(
        parsed.data.availableUnits ?? existing.availableUnits
      );
      const nextImageUrl =
        parsed.data.imageUrl === null || parsed.data.imageUrl === ""
          ? null
          : typeof parsed.data.imageUrl === "string"
          ? parsed.data.imageUrl.trim()
          : existing.imageUrl ?? null;

      if (name.length < 3 || brandModel.length < 2 || serialCode.length < 2) {
        return {
          status: 400,
          body: {
            error: "Equipment name, brand/model, and serial code are required.",
          },
        };
      }

      if (
        !EQUIPMENT_CATEGORIES.includes(
          category as (typeof EQUIPMENT_CATEGORIES)[number]
        )
      ) {
        return { status: 400, body: { error: "Invalid category." } };
      }

      if (!VALID_CONDITIONS.includes(condition)) {
        return { status: 400, body: { error: "Invalid condition." } };
      }

      if (!Number.isFinite(totalUnits) || totalUnits < 1) {
        return {
          status: 400,
          body: { error: "Total units must be at least 1." },
        };
      }

      if (
        !Number.isFinite(availableUnits) ||
        availableUnits < 0 ||
        availableUnits > totalUnits
      ) {
        return {
          status: 400,
          body: {
            error: "Available units must be between 0 and total units.",
          },
        };
      }

      await updateEquipmentItem(id, {
        name,
        brand_model: brandModel,
        serial_code: serialCode,
        category,
        storage_location: storageLocation,
        condition,
        total_units: Math.floor(totalUnits),
        available_units: Math.floor(availableUnits),
        image_url: nextImageUrl,
      });

      const adminName = session.admin.fullName;
      const adminEmail = session.admin.email;
      const isFacility = category === "Campus Facilities";

      await recordAuditLog({
        actorName: adminName,
        actorEmail: adminEmail,
        actorRole: "Admin",
        category: "Inventory",
        action: isFacility ? "Facility Updated" : "Equipment Updated",
        target: `${serialCode} · ${name}`,
        details: `Condition: ${condition}, Available: ${Math.floor(availableUnits)}/${Math.floor(totalUnits)}.`,
      });

      return {
        status: 200,
        body: {
          message: `Updated "${name}" (${serialCode}).`,
          ...(await getAdminOverviewPayload()),
        },
      };
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : "Unable to update equipment.";
        return {
          status: 500,
          body: { error: msg },
        };
      }
    }
  );
}

export async function DELETE(request: NextRequest) {
  const session = await requireEquipmentAdmin(request);
  if (session.error) return session.error;

  const parsed = await readJsonBody<DeleteEquipmentPayload>(request);
  if ("error" in parsed) {
    return NextResponse.json({ error: parsed.error }, { status: 400 });
  }

  return withIdempotency(
    request,
    `admin:equipment:delete:${session.admin.id}`,
    parsed.rawBody,
    async () => {
      try {
      const id = (parsed.data.id ?? "").trim();
      if (!id) {
        return { status: 400, body: { error: "Equipment ID is required." } };
      }

      const existing = await getEquipmentById(id);
      if (!existing) {
        return {
          status: 200,
          body: {
            message: "Equipment already removed.",
            ...(await getAdminOverviewPayload()),
          },
        };
      }

      const requests = await listRequests();
      const hasActiveBorrow = requests.some(
        (r) => r.equipmentId === id && r.status === "Approved"
      );
      if (hasActiveBorrow) {
        return {
          status: 409,
          body: {
            error: `Cannot delete "${existing.name}" while it has active approved borrows.`,
          },
        };
      }

      await deleteRequestsByEquipment(id);
      await deleteEquipmentItem(id);

      const adminName = session.admin.fullName;
      const adminEmail = session.admin.email;
      const isFacility = existing.category === "Campus Facilities";

      await recordAuditLog({
        actorName: adminName,
        actorEmail: adminEmail,
        actorRole: "Admin",
        category: "Inventory",
        action: isFacility ? "Facility Removed" : "Equipment Removed",
        target: `${existing.serialCode} · ${existing.name}`,
        details: `Removed from ${existing.category}.`,
      });

      return {
        status: 200,
        body: {
          message: `Removed "${existing.name}" from ${
            isFacility ? "campus facilities" : "inventory"
          }.`,
          ...(await getAdminOverviewPayload()),
        },
      };
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : "Unable to remove equipment.";
        return {
          status: 500,
          body: { error: msg },
        };
      }
    }
  );
}
