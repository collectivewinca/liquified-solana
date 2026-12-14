import { NextResponse } from "next/server";
import { getCoinGeckoReferenceSnapshot } from "@/lib/coingecko";
import { getVerdicts } from "@/lib/guard";
import { verifySignature } from "@/lib/solana";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

interface RouteContext {
  params: Promise<{ signature: string }>;
}

export async function GET(_request: Request, context: RouteContext) {
  const { signature } = await context.params;
  try {
    const result = await getVerdicts();
    const reference = await getCoinGeckoReferenceSnapshot();
    return NextResponse.json(await verifySignature(signature, result.verdicts, reference.snapshot), { headers: { "cache-control": "no-store" } });
  } catch (error) {
    return NextResponse.json(
      { error: "verification_failed", message: error instanceof Error ? error.message : String(error) },
      { status: 502 }
    );
  }
}
