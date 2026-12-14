import { describe, expect, it } from "vitest";
import { coinGeckoReferenceSnapshotHash, fallbackCoinGeckoReferenceSnapshot } from "../lib/coingecko";
import { syntheticRouteVerdict } from "../lib/fixture";
import { evidenceHash } from "../lib/hash";
import { COINGECKO_REFERENCE_MEMO_PREFIX, coinGeckoReferenceMemoTextForHash, verifyMemoPayloads } from "../lib/solana";

describe("verification of CoinGecko reference Memos", () => {
  it("uses the cg-ref memo prefix", () => {
    expect(coinGeckoReferenceMemoTextForHash("abc123")).toBe(`${COINGECKO_REFERENCE_MEMO_PREFIX}abc123`);
    expect(COINGECKO_REFERENCE_MEMO_PREFIX).toBe("liquified-guard:cg-ref:v1:");
  });

  it("recomputes and matches verdict and reference snapshot hashes without network access", () => {
    const verdict = syntheticRouteVerdict();
    const snapshot = fallbackCoinGeckoReferenceSnapshot();
    const verdictHash = evidenceHash(verdict.evidence);
    const referenceHash = coinGeckoReferenceSnapshotHash(snapshot);
    const result = verifyMemoPayloads({
      signature: "fixture-signature",
      payloads: [
        { kind: "verdict", hash: verdictHash, text: `liquified-guard:v1:${verdictHash}` },
        { kind: "coingecko-reference", hash: referenceHash, text: coinGeckoReferenceMemoTextForHash(referenceHash) }
      ],
      verdicts: [verdict],
      referenceSnapshot: snapshot,
      attestations: {}
    });

    expect(result.status).toBe("match");
    expect(result.matches).toHaveLength(1);
    expect(result.matches[0].recomputedHash).toBe(verdictHash);
    expect(result.referenceMatches).toHaveLength(1);
    expect(result.referenceMatches[0].recomputedHash).toBe(referenceHash);
  });

  it("reports no-match when memo hashes do not recompute to local data", () => {
    const result = verifyMemoPayloads({
      signature: "fixture-signature",
      payloads: [{ kind: "coingecko-reference", hash: "0".repeat(64), text: coinGeckoReferenceMemoTextForHash("0".repeat(64)) }],
      verdicts: [],
      referenceSnapshot: fallbackCoinGeckoReferenceSnapshot(),
      attestations: {}
    });
    expect(result.status).toBe("no-match");
    expect(result.referenceMatches).toHaveLength(0);
  });
});
