import type { JupiterOrderbook, OrderbookLevel } from "./types";

function numeric(value: number | string | undefined): number {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
}

function depth(levels: OrderbookLevel[] | undefined, priceDivisor: number, maxLevels = 8): number {
  if (!levels) return 0;
  return levels.slice(0, maxLevels).reduce((sum, [price, quantity]) => {
    const p = numeric(price) / priceDivisor;
    const q = numeric(quantity);
    return sum + Math.max(0, p) * Math.max(0, q);
  }, 0);
}

export function orderbookDepthUsd(book: JupiterOrderbook | null | undefined): number {
  if (!book) return 0;
  const yesDepth = book.yes_dollars?.length ? depth(book.yes_dollars, 1) : depth(book.yes, 100);
  const noDepth = book.no_dollars?.length ? depth(book.no_dollars, 1) : depth(book.no, 100);
  return Number((yesDepth + noDepth).toFixed(2));
}

export function liquidityScore(depthUsd: number): number {
  if (!Number.isFinite(depthUsd) || depthUsd <= 0) return 0;
  return Math.max(1, Math.min(100, Math.round(Math.log10(depthUsd + 1) * 25)));
}
