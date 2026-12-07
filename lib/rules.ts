import type { ComparisonResult, VenueSnapshot } from "./types";

const SOURCE_PATTERNS: Array<[string, RegExp]> = [
  ["CF Benchmarks", /\bcf\b|cf benchmarks|cf bitcoin real-time index|brti/i],
  ["Binance", /\bbinance\b/i],
  ["Coinbase", /\bcoinbase\b/i],
  ["Chainlink", /\bchainlink\b/i],
  ["BEA", /\bbea\b|bureau of economic analysis/i],
  ["NBER", /\bnber\b|national bureau of economic research/i],
  ["Federal Reserve", /federal reserve|fomc\b/i],
  ["certified election results", /certified|inaugurat/i],
  ["news-network call", /associated press|\bap\b|major networks|news networks/i],
  ["official US government", /white house|treasury|official us|u\.s\. government|executive order/i]
];

const UNDERLYING_PATTERNS: Array<[string, RegExp]> = [
  ["bitcoin", /\bbitcoin\b|\bbtc\b/i],
  ["ethereum", /\bethereum\b|\beth\b/i],
  ["US presidential election", /presidential election|presidency|president\b/i],
  ["Federal Reserve rates", /federal reserve|interest rates|rate cuts?|fomc\b/i],
  ["US recession", /\brecession\b|gdp growth/i],
  ["Bitcoin reserve", /bitcoin reserve|strategic bitcoin|government-held stockpile/i]
];

function corpus(venue: VenueSnapshot): string {
  if (venue.rules) return [venue.marketTitle, venue.rules].filter(Boolean).join("\n");
  return [venue.registryFraming, venue.registryResolution, venue.marketTitle].filter(Boolean).join("\n");
}

export function extractCurrencyThresholds(text: string): number[] {
  const values = new Set<number>();
  const patterns = [
    /\$\s*(\d[\d,]*(?:\.\d+)?)\s*([kKmM])?/g,
    /(?:above|over|reach(?:es)?|hit|threshold(?: of)?|price(?: level)?(?: of)?)\s+(?:the\s+)?(\d[\d,]*(?:\.\d+)?)\s*([kKmM])?/gi,
    /\b(\d+(?:\.\d+)?)\s*([kKmM])\b/gi
  ];
  for (const pattern of patterns) {
    for (const match of text.matchAll(pattern)) {
      const raw = Number(match[1].replaceAll(",", ""));
      if (!Number.isFinite(raw)) continue;
      const suffix = (match[2] || "").toLowerCase();
      const multiplier = suffix === "k" ? 1_000 : suffix === "m" ? 1_000_000 : 1;
      const value = raw * multiplier;
      if (value < 100) continue;
      if (value >= 100 && value < 100_000_000) values.add(Math.round(value * 100) / 100);
    }
  }
  return [...values].sort((a, b) => a - b);
}

function numbersOverlap(a: number[], b: number[]): boolean | null {
  if (!a.length || !b.length) return null;
  return a.some((x) => b.some((y) => Math.abs(x - y) / Math.max(x, y) < 0.015));
}

export function extractUnderlying(text: string): string[] {
  const found = UNDERLYING_PATTERNS.filter(([, pattern]) => pattern.test(text)).map(([label]) => label);
  if (found.includes("bitcoin") && found.includes("Bitcoin reserve")) return ["Bitcoin reserve"];
  return found;
}

export function extractResolutionSources(text: string): string[] {
  return SOURCE_PATTERNS.filter(([, pattern]) => pattern.test(text)).map(([label]) => label);
}

function closeMillis(value: string | null): number | null {
  if (!value) return null;
  const ms = Date.parse(value);
  return Number.isFinite(ms) ? ms : null;
}

function sameCloseDate(a: VenueSnapshot, b: VenueSnapshot): boolean | null {
  const am = closeMillis(a.closeTime);
  const bm = closeMillis(b.closeTime);
  if (am === null || bm === null) return null;
  return Math.abs(am - bm) <= 36 * 60 * 60 * 1000;
}

function includesAny(text: string, patterns: RegExp[]): boolean {
  return patterns.some((pattern) => pattern.test(text));
}

function semanticMismatchReasons(kText: string, pText: string): string[] {
  const reasons: string[] = [];
  const creation = /creat(?:e|es|ing|ion)|establish|formal government-held stockpile/i;
  const holding = /\bholds?\b|\bholding\b|in its reserves/i;
  if (creation.test(kText) && holding.test(pText) && /bitcoin reserve|stockpile|reserves/i.test(kText + pText)) {
    reasons.push(
      "RESOLUTION_TRIGGER_MISMATCH: Kalshi requires creation of a formal government-held Bitcoin stockpile; Polymarket uses government holding of qualifying Bitcoin."
    );
  }

  const kBeaOnly = /bureau of economic analysis|\bbea\b/i.test(kText) && !/\bnber\b/i.test(kText);
  const pBeaOrNber = /bureau of economic analysis|\bbea\b/i.test(pText) && /\bnber\b/i.test(pText);
  if (kBeaOnly && pBeaOrNber) {
    reasons.push(
      "RESOLUTION_SCOPE_MISMATCH: Kalshi uses the BEA two-quarter condition only; Polymarket also permits an NBER announcement."
    );
  }

  const kInauguration = /inaugurat/i.test(kText);
  const pElectionCall = includesAny(pText, [/associated press/i, /major networks/i, /news networks/i]);
  if (kInauguration && pElectionCall) {
    reasons.push(
      "RESOLUTION_TIMING_MISMATCH: Kalshi waits for inauguration; Polymarket can resolve from election-result calls."
    );
  }
  return reasons;
}

export function compareVenueRules(kalshi: VenueSnapshot, polymarket: VenueSnapshot): ComparisonResult {
  const kText = corpus(kalshi);
  const pText = corpus(polymarket);
  const reasons: string[] = [];

  const kThresholds = extractCurrencyThresholds(kText);
  const pThresholds = extractCurrencyThresholds(pText);
  const threshold = numbersOverlap(kThresholds, pThresholds);
  if (threshold === false) {
    reasons.push(
      `THRESHOLD_MISMATCH: Kalshi references ${kThresholds.join(", ") || "no detectable threshold"}; Polymarket references ${pThresholds.join(", ") || "no detectable threshold"}.`
    );
  }

  const closeDate = sameCloseDate(kalshi, polymarket);
  if (closeDate === false) {
    reasons.push(`CLOSE_DATE_MISMATCH: Kalshi closes at ${kalshi.closeTime}; Polymarket closes at ${polymarket.closeTime}.`);
  }

  const kUnderlying = extractUnderlying(kText);
  const pUnderlying = extractUnderlying(pText);
  const underlyingOverlap = kUnderlying.some((item) => pUnderlying.includes(item));
  const underlying = kUnderlying.length && pUnderlying.length ? underlyingOverlap : null;
  if (underlying === false) {
    reasons.push(
      `UNDERLYING_MISMATCH: Kalshi resolves on ${kUnderlying.join(", ") || "an undetected underlying"}; Polymarket resolves on ${pUnderlying.join(", ") || "an undetected underlying"}.`
    );
  }

  const kSources = extractResolutionSources(kText);
  const pSources = extractResolutionSources(pText);
  const overlappingSources = kSources.filter((item) => pSources.includes(item));
  let resolutionSource: boolean | null = null;
  if (kSources.length && pSources.length) resolutionSource = overlappingSources.length > 0;
  if (resolutionSource === false) {
    reasons.push(
      `RESOLUTION_SOURCE_MISMATCH: Kalshi uses ${kSources.join(", ") || "no detected source"}; Polymarket uses ${pSources.join(", ") || "no detected source"}.`
    );
  }

  reasons.push(...semanticMismatchReasons(kText, pText));

  const sideInversion = kalshi.sideInverted !== polymarket.sideInverted;
  const failedChecks = [threshold, closeDate, underlying, resolutionSource].filter((check) => check === false).length;
  const semanticFailures = reasons.filter((reason) => reason.startsWith("RESOLUTION_") && reason !== undefined).length;
  const refuse = reasons.length > 0;
  const confidence = refuse
    ? Math.max(0.55, Math.min(0.98, 0.62 + failedChecks * 0.08 + semanticFailures * 0.06))
    : sideInversion
      ? 0.82
      : 0.91;

  return {
    verdict: refuse ? "REFUSE" : "ROUTE",
    confidence: Number(confidence.toFixed(2)),
    reasons,
    checks: {
      threshold,
      closeDate,
      underlying,
      resolutionSource,
      sideInversion
    }
  };
}
