import { describe, expect, it } from "vitest";
import { canonicalJson, evidenceHash } from "@/lib/hash";
import type { CanonicalEvidence } from "@/lib/types";

describe("hash canonicalization", () => {
  it("sorts object keys recursively", () => {
    expect(canonicalJson({ z: 1, a: { d: 2, c: 3 } })).toBe('{"a":{"c":3,"d":2},"z":1}');
  });

  it("produces stable evidence hashes independent of input key order", () => {
    const base = {
      pairId: "pair",
      kalshiEventId: "K",
      polymarketEventId: "P",
      kalshiRulesHash: "aa",
      polymarketRulesHash: "bb",
      verdict: "REFUSE",
      reasons: ["one", "two"],
      timestamp: "2026-01-01T00:00:00.000Z"
    } as CanonicalEvidence;
    const reordered = {
      timestamp: base.timestamp,
      reasons: base.reasons,
      verdict: base.verdict,
      polymarketRulesHash: base.polymarketRulesHash,
      kalshiRulesHash: base.kalshiRulesHash,
      polymarketEventId: base.polymarketEventId,
      kalshiEventId: base.kalshiEventId,
      pairId: base.pairId
    } as CanonicalEvidence;
    expect(evidenceHash(reordered)).toBe(evidenceHash(base));
    expect(evidenceHash(base)).toMatch(/^[a-f0-9]{64}$/);
  });
});
