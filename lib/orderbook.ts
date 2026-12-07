import type { JupiterOrderbook, OrderbookLevel } from "./types";

function numeric(value: number | string | undefined): number {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
}

function depth(levels: OrderbookLevel[] | undefined, maxLevels = 8): number {
  if (!levels) return 0;
  return levels.slice(0, maxLevels).reduce((sum, [price, quantity]) => {
    const p = numeric(price);
    const q = numeric(quantity);
    return sum + Math.max(0, p) * Math.max(0, q);
  }, 0);
}

export function orderbookDepthUsd(book: JupiterOrderbook | null | undefined): number {
  if (!book) return 0;
  const yesLevels = book.yes_dollars?.length ? book.yes_dollars : book.yes;
  const noLevels = book.no_dollars?.length ? book.no_dollars : book.no;
  return Number((depth(yesLevels) + depth(noLevels)).toFixed(2));
}

export function liquidityScore(depthUsd: number): number {
  if (!Number.isFinite(depthUsd) || depthUsd <= 0) return 0;
  return Math.max(1, Math.min(100, Math.round(Math.log10(depthUsd + 1) * 25)));
}
