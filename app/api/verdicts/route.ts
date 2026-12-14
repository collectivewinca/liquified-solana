import { NextResponse } from "next/server";
import { getVerdicts } from "@/lib/guard";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const result = await getVerdicts();
  return NextResponse.json(result, {
    headers: { "cache-control": "no-store" }
  });
}
