import { describe, expect, it } from "vitest";
import book from "./fixtures/orderbook.json";
import { liquidityScore, orderbookDepthUsd } from "@/lib/orderbook";
import type { JupiterOrderbook } from "@/lib/types";

describe("order book liquidity", () => {
  it("sums exact dollar-price levels across YES and NO bids", () => {
    expect(orderbookDepthUsd(book as JupiterOrderbook)).toBe(159);
  });

  it("treats fallback integer prices as cents", () => {
    expect(orderbookDepthUsd({ yes: [[84, 100]], no: [[15, 200]] })).toBe(114);
  });

  it("maps zero depth to zero and larger depth to a bounded score", () => {
    expect(liquidityScore(0)).toBe(0);
    expect(liquidityScore(159)).toBeGreaterThan(0);
    expect(liquidityScore(1_000_000_000)).toBe(100);
  });
});
