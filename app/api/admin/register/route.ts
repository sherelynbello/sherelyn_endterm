import { adminResponse } from "@/lib/admin-session";

export async function POST() {
  return adminResponse({
    error: "Equipment Borrowing administrators are provisioned in JDJS Connected site admins.",
    code: "JDJS_ADMIN_PROVISIONING_REQUIRED",
  }, 410);
}
