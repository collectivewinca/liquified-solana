import { NextResponse } from "next/server";
import { verifySignature } from "@/lib/solana";
import { readReferenceSnapshot, readVerdictCache } from "@/lib/state";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

interface RouteContext {
  params: Promise<{ signature: string }>;
}

export async function GET(_request: Request, context: RouteContext) {
  const { signature } = await context.params;
  try {
    const [verdictCache, referenceSnapshot] = await Promise.all([readVerdictCache(), readReferenceSnapshot()]);
    return NextResponse.json(await verifySignature(signature, verdictCache?.verdicts ?? [], referenceSnapshot), { headers: { "cache-control": "no-store" } });
  } catch (error) {
    return NextResponse.json(
      { error: "verification_failed", message: error instanceof Error ? error.message : String(error) },
      { status: 502 }
    );
  }
}
