
import { connection, NextResponse } from "next/server";
import { fetchJdjsCatalog } from "@/lib/jdjs-connect";

export async function GET() {
  await connection();
  const catalog = await fetchJdjsCatalog();
  return NextResponse.json(catalog, {
    headers: {
      "Cache-Control": "no-store",
    },
  });
}
