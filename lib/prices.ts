import type { JupiterPricing, NormalizedPrices } from "./types";

export function microUsdToProbability(value: number | null | undefined): number | null {
  if (value === null || value === undefined || !Number.isFinite(value)) return null;
  return Number((value / 1_000_000).toFixed(6));
}

function midpoint(a: number | null, b: number | null): number | null {
  if (a === null && b === null) return null;
  if (a === null) return b;
  if (b === null) return a;
  return Number(((a + b) / 2).toFixed(6));
}

export function normalizePricing(pricing: JupiterPricing | null | undefined): NormalizedPrices {
  const yesAsk = microUsdToProbability(pricing?.buyYesPriceUsd);
  const yesBid = microUsdToProbability(pricing?.sellYesPriceUsd);
  const noAsk = microUsdToProbability(pricing?.buyNoPriceUsd);
  const noBid = microUsdToProbability(pricing?.sellNoPriceUsd);
  return {
    yesProbability: midpoint(yesBid, yesAsk),
    noProbability: midpoint(noBid, noAsk),
    yesBid,
    yesAsk,
    noBid,
    noAsk
  };
}

export function alignedYesProbability(prices: NormalizedPrices, sideInverted: boolean): number | null {
  if (prices.yesProbability === null) return null;
  if (!sideInverted) return prices.yesProbability;
  return Number((1 - prices.yesProbability).toFixed(6));
}

export function crossVenueSpread(a: number | null, b: number | null): number | null {
  if (a === null || b === null) return null;
  return Number(Math.abs(a - b).toFixed(6));
}
