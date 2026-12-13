import { NextRequest } from "next/server";
import { adminResponse, requireEquipmentAdmin } from "@/lib/admin-session";
import { fetchJdjsCatalog } from "@/lib/jdjs-connect";
import { getAdminOverviewPayload } from "@/lib/university-store";

export async function GET(request: NextRequest) {
  const session = await requireEquipmentAdmin(request);
  if (session.error) return session.error;
  try {
    const [overview, catalog] = await Promise.all([
      getAdminOverviewPayload(),
      fetchJdjsCatalog(),
    ]);
    return adminResponse({
      ...overview,
      catalogColleges: catalog.colleges,
      catalogCourses: catalog.courses,
      catalogSource: catalog.source,
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to load admin overview data.";
    console.error("Admin overview error:", message);
    return adminResponse({ error: message }, 500);
  }
}
