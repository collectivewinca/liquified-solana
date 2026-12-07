import { describe, expect, it } from "vitest";
import { alignedYesProbability, crossVenueSpread, microUsdToProbability, normalizePricing } from "@/lib/prices";

describe("price normalization", () => {
  it("normalizes micro-USD prices to probabilities", () => {
    expect(microUsdToProbability(850000)).toBe(0.85);
    expect(microUsdToProbability(10000)).toBe(0.01);
    expect(microUsdToProbability(null)).toBeNull();
  });

  it("derives YES and NO mid probabilities without blending venues", () => {
    const prices = normalizePricing({
      buyYesPriceUsd: 850000,
      sellYesPriceUsd: 840000,
      buyNoPriceUsd: 160000,
      sellNoPriceUsd: 150000
    });
    expect(prices.yesProbability).toBe(0.845);
    expect(prices.noProbability).toBe(0.155);
    expect(alignedYesProbability(prices, true)).toBe(0.155);
  });

  it("computes cross-venue spread as an absolute probability difference", () => {
    expect(crossVenueSpread(0.7, 0.62)).toBe(0.08);
    expect(crossVenueSpread(null, 0.62)).toBeNull();
  });
});
