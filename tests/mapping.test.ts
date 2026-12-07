import { describe, expect, it } from "vitest";
import fixture from "./fixtures/polymarket-event.json";
import { kalshiEventCandidates, scorePolymarketCandidate, selectPolymarketMarket } from "@/lib/mapping";
import type { JupiterEvent, RegistryEntry } from "@/lib/types";

const entry: RegistryEntry = {
  id: "test_pair",
  title: "Testcoin reaches $100k in 2026",
  kind: "registry",
  kalshi: {
    ticker: "KXTEST-26DEC31-99999.99",
    slug: null,
    framing: "Testcoin price > $99,999.99 by Dec 31, 2026",
    resolution: "Fictional test index",
    side_inverted: false
  },
  polymarket: {
    ticker: null,
    slug: "will-testcoin-hit-100k-by-december-31-2026",
    framing: "Testcoin hit $100k by December 31, 2026",
    resolution: "Fictional test index",
    side_inverted: false
  }
};

describe("registry mapping", () => {
  it("derives parent Kalshi event candidates from market tickers", () => {
    expect(kalshiEventCandidates("KXTEST-26DEC31-99999.99")).toEqual([
      "KXTEST-26DEC31-99999.99",
      "KXTEST-26DEC31"
    ]);
  });

  it("scores exact slug matches above partial matches", () => {
    const exact = { eventId: "POLY-1", metadata: { slug: entry.polymarket!.slug, title: "exact" } } as JupiterEvent;
    const partial = { eventId: "POLY-2", metadata: { slug: "testcoin-updown", title: "Testcoin updown" } } as JupiterEvent;
    expect(scorePolymarketCandidate(entry.polymarket!.slug!, exact)).toBeGreaterThan(scorePolymarketCandidate(entry.polymarket!.slug!, partial));
  });

  it("selects the dated market matching the registry pair", () => {
    const selected = selectPolymarketMarket(fixture as JupiterEvent, entry);
    expect(selected?.marketId).toBe("POLY-111");
  });
});
