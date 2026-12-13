import { NextRequest } from "next/server";
import { adminResponse, endAdminSession, requireEquipmentAdmin } from "@/lib/admin-session";

export async function GET(request: NextRequest) {
  const session = await requireEquipmentAdmin(request);
  return session.error ?? adminResponse({ admin: session.admin });
}

export async function DELETE(request: NextRequest) {
  return endAdminSession(request);
}
