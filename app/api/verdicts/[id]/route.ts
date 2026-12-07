import { NextResponse } from "next/server";
import { getVerdict } from "@/lib/guard";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

interface RouteContext {
  params: Promise<{ id: string }>;
}

export async function GET(_request: Request, context: RouteContext) {
  const { id } = await context.params;
  const verdict = await getVerdict(id);
  if (!verdict) return NextResponse.json({ error: "verdict_not_found" }, { status: 404 });
  return NextResponse.json(verdict, { headers: { "cache-control": "no-store" } });
}
