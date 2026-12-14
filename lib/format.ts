export function formatProbability(value: number | null): string {
  return value === null ? "no data" : `${(value * 100).toFixed(1)}%`;
}

export function formatSpread(value: number | null): string {
  return value === null ? "no data" : `${(value * 100).toFixed(1)} pts`;
}

export function formatUsd(value: number): string {
  if (!value) return "$0";
  return new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 }).format(value);
}

export function formatUsdPrecise(value: number | null): string {
  if (value === null) return "no data";
  return new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 2 }).format(value);
}

export function formatPercent(value: number | null): string {
  if (value === null) return "no data";
  return `${value.toFixed(2)}%`;
}

export function shortHash(value: string | null | undefined): string {
  if (!value) return "none";
  return `${value.slice(0, 10)}…${value.slice(-6)}`;
}
