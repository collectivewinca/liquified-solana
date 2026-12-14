import "server-only";
import { getCoinGeckoReferenceSnapshot } from "./coingecko";
import { readReferenceSnapshot, writeReferenceSnapshotIfChanged } from "./state";
import type { CoinGeckoReferenceSnapshot } from "./types";

export async function referenceSnapshotForAttestation(): Promise<{
  snapshot: CoinGeckoReferenceSnapshot;
  sourceStatus: "persisted-snapshot" | "live" | "fallback-snapshot";
}> {
  const persisted = await readReferenceSnapshot();
  if (persisted) return { snapshot: persisted, sourceStatus: "persisted-snapshot" };
  const fresh = await getCoinGeckoReferenceSnapshot();
  await writeReferenceSnapshotIfChanged(fresh.snapshot);
  return fresh;
}
