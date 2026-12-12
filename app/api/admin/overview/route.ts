import { connection, NextResponse } from "next/server";
import { getAdminOverviewPayload } from "@/lib/university-store";

export async function GET() {
  await connection();
  return NextResponse.json(await getAdminOverviewPayload());
}
