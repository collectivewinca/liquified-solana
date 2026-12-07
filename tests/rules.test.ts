import { describe, expect, it } from "vitest";
import { compareVenueRules, extractCurrencyThresholds } from "@/lib/rules";
import type { VenueSnapshot } from "@/lib/types";

function venue(overrides: Partial<VenueSnapshot>): VenueSnapshot {
  return {
    venue: "kalshi",
    registryRef: "fixture",
    eventId: "event",
    marketId: "market",
    eventTitle: "Fixture event",
    marketTitle: "Fixture market",
    status: "open",
    closeTime: "2026-12-31T23:59:00.000Z",
    rules: "",
    registryFraming: "",
    registryResolution: "",
    sideInverted: false,
    prices: {
      yesProbability: 0.5,
      noProbability: 0.5,
      yesBid: 0.49,
      yesAsk: 0.51,
      noBid: 0.49,
      noAsk: 0.51
    },
    alignedYesProbability: 0.5,
    orderbookDepthUsd: 0,
    unavailableReason: null,
    ...overrides
  };
}

describe("deterministic rule checks", () => {
  it("extracts currency thresholds including k suffixes", () => {
    expect(extractCurrencyThresholds("Testcoin above $99,999.99 or 100k")).toEqual([99999.99, 100000]);
  });

  it("routes materially identical fictional rulebooks", () => {
    const text = "Resolves Yes if Testcoin reaches $100,000 by December 31, 2026 using the Fictional Reference Index.";
    const result = compareVenueRules(
      venue({ rules: text, registryFraming: "Testcoin reaches $100,000", registryResolution: "Fictional Reference Index" }),
      venue({ venue: "polymarket", rules: text, registryFraming: "Testcoin reaches $100,000", registryResolution: "Fictional Reference Index" })
    );
    expect(result.verdict).toBe("ROUTE");
    expect(result.reasons).toEqual([]);
  });

  it("does not read a 1m candle interval as a million-dollar threshold", () => {
    expect(extractCurrencyThresholds('Binance chart settings on "1m" for one-minute candles')).toEqual([]);
  });

  it.each([
    ["liq_btc_150k_2026", "KXBTCMAXY-26DEC31-149999.99", "POLY-573656", "Above $149,999.99", "When will Bitcoin hit $150k?", "Bitcoin hit $150k by December 31, 2026"],
    ["liq_btc_200k_2026", "KXBTCMAXY-26DEC31-199999.99", "POLY-701486", "Above $199,999.99", "When will Bitcoin hit $200k?", "Bitcoin hit $200k by December 31, 2026"],
    ["liq_eth_4k_2026", "KXETHMAXY-27JAN01-4000.00", "POLY-701548", "Above $4,000", "Will Ethereum hit $4,000 in 2026?", "Ethereum hit $4,000 by December 31, 2026"],
    ["liq_eth_5k_2026", "KXETHMAXY-27JAN01-5000.00", "POLY-701546", "Above $5,000", "Will Ethereum hit $5,000 in 2026?", "Ethereum hit $5,000 by December 31, 2026"]
  ])("does not produce a false threshold mismatch for %s", (_id, marketId, polymarketMarketId, marketTitle, eventTitle, framing) => {
    const kalshi = venue({
      marketId,
      marketTitle,
      eventTitle: "How high will the asset get in 2026?",
      registryFraming: framing,
      rules: "If the asset price according to CF Benchmarks is above the titled strike before the deadline, the market resolves to Yes."
    });
    const polymarket = venue({
      venue: "polymarket",
      marketId: polymarketMarketId,
      marketTitle: "by December 31, 2026",
      eventTitle,
      registryFraming: framing,
      rules: 'Resolves Yes if any Binance one-minute candle reaches the titled price. Use chart settings on "1m" for one-minute candles.'
    });
    const result = compareVenueRules(kalshi, polymarket);
    expect(result.reasons.some((reason) => reason.includes("THRESHOLD_MISMATCH"))).toBe(false);
  });

  it("refuses the create-versus-hold Bitcoin reserve mirage", () => {
    const kalshi = venue({
      rules: "Resolves Yes if the administration takes action creating a formal government-held stockpile of Bitcoin before Jan 1, 2027.",
      registryFraming: "Creates a formal government-held Bitcoin stockpile",
      registryResolution: "Official action",
      closeTime: "2027-01-01T15:00:00.000Z"
    });
    const poly = venue({
      venue: "polymarket",
      rules: "Resolves Yes if the US government holds any amount of Bitcoin in its reserves by Dec 31, 2026.",
      registryFraming: "Government holds any Bitcoin in reserves",
      registryResolution: "Official information",
      closeTime: "2026-12-31T00:00:00.000Z"
    });
    const result = compareVenueRules(kalshi, poly);
    expect(result.verdict).toBe("REFUSE");
    expect(result.confidence).toBe(0.84);
    expect(result.reasons[0]).toContain("MIRAGE_CREATE_VS_HOLD");
    expect(result.reasons[0]).toMatch(/^CRITICAL: /);
  });

  it("refuses a BEA-only rule against a broader BEA-or-NBER rule", () => {
    const result = compareVenueRules(
      venue({
        rules: "If there are two consecutive quarters of negative GDP growth in 2025 or 2026, according to the Bureau of Economic Analysis, then the market resolves to Yes."
      }),
      venue({
        venue: "polymarket",
        rules: "Resolves Yes if two consecutive quarters are negative as reported by the Bureau of Economic Analysis (BEA), or if the National Bureau of Economic Research (NBER) publicly announces that a recession has occurred."
      })
    );
    expect(result.verdict).toBe("REFUSE");
    expect(result.reasons.some((reason) => reason.includes("RESOLUTION_SCOPE_MISMATCH"))).toBe(true);
  });

  it("refuses disjoint price-resolution sources", () => {
    const base = "Resolves Yes if Bitcoin reaches $100,000 by December 31, 2026 according to ";
    const result = compareVenueRules(
      venue({ rules: `${base} CF Benchmarks BRTI.`, registryResolution: "CF Benchmarks BRTI" }),
      venue({ venue: "polymarket", rules: `${base} Binance BTC/USDT.`, registryResolution: "Binance BTC/USDT" })
    );
    expect(result.verdict).toBe("REFUSE");
    expect(result.reasons.some((reason) => reason.includes("RESOLUTION_SOURCE_MISMATCH"))).toBe(true);
  });
});
