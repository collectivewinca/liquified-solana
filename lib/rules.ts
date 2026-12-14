import { sortReasonsBySeverity } from "./reasons";
import type { ComparisonResult, VenueSnapshot } from "./types";

const SOURCE_PATTERNS: Array<[string, RegExp]> = [
  ["CF Benchmarks", /\bCF Benchmarks\b|\bCF Bitcoin Real-Time Index\b|\bBRTI\b/i],
  ["Binance", /\bBinance\b/i],
  ["Coinbase", /\bCoinbase\b/i],
  ["Chainlink", /\bChainlink\b/i],
  ["BEA", /\bBEA\b|\bBureau of Economic Analysis\b/i],
  ["NBER", /\bNBER\b|\bNational Bureau of Economic Research\b/i],
  ["certified election results", /\bcertified election results?\b|\binauguration\b/i],
  ["news-network call", /\bAssociated Press\b|\bAP\b|\bmajor news networks\b/i],
  ["official US government", /\bWhite House\b|\bUS Treasury\b|\bofficial US government\b|\bexecutive order\b/i]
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

function addThreshold(values: Set<number>, rawText: string, suffixText: string | undefined) {
  const raw = Number(rawText.replaceAll(",", ""));
  if (!Number.isFinite(raw)) return;
  const suffix = (suffixText || "").toLowerCase();
  const multiplier = suffix === "k" ? 1_000 : suffix === "m" ? 1_000_000 : 1;
  const value = raw * multiplier;
  if (value >= 100 && value < 100_000_000) values.add(Math.round(value * 100) / 100);
}

function hasPriceContext(text: string, start: number, end: number): boolean {
  const before = text.slice(Math.max(0, start - 40), start);
  const after = text.slice(end, end + 28);
  if (/\b(?:minute|candle|chart|hour|day|week|month|year)\b/i.test(after)) return false;
  const priceLead = /(?:above|over|reach(?:es)?|hit(?:s)?|cross(?:es)?|threshold(?: of)?|strike(?: of)?|price(?: level)?(?: of)?|at least|greater than|less than|below|under)\b/i;
  return priceLead.test(before) || /^\s*(?:threshold|strike|price|level|mark)\b/i.test(after);
}

export function extractCurrencyThresholds(text: string): number[] {
  const values = new Set<number>();
  for (const match of text.matchAll(/\$\s*(\d[\d,]*(?:\.\d+)?)\s*([kKmM])?/g)) {
    addThreshold(values, match[1], match[2]);
  }
  for (const match of text.matchAll(/\b(\d[\d,]*(?:\.\d+)?)\s*([kKmM])\b/g)) {
    const end = (match.index ?? 0) + match[0].length;
    if (hasPriceContext(text, match.index ?? 0, end)) addThreshold(values, match[1], match[2]);
  }
  return [...values].sort((a, b) => a - b);
}

export function extractVenueThresholds(venue: VenueSnapshot, text: string): number[] {
  const structured = new Set<number>();
  const strike = venue.venue === "kalshi" ? venue.marketId?.match(/-(\d+(?:\.\d+)?)$/) : null;
  if (strike) addThreshold(structured, strike[1], undefined);
  for (const value of extractCurrencyThresholds([venue.marketTitle, venue.eventTitle, venue.registryFraming].filter(Boolean).join("\n"))) {
    structured.add(value);
  }
  if (structured.size) return [...structured].sort((a, b) => a - b);
  return extractCurrencyThresholds(text);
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
      "MIRAGE_CREATE_VS_HOLD: Kalshi requires creation of a formal government-held Bitcoin stockpile; Polymarket uses government holding of qualifying Bitcoin."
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

  const kThresholds = extractVenueThresholds(kalshi, kText);
  const pThresholds = extractVenueThresholds(polymarket, pText);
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
  const semanticFailures = reasons.filter((reason) => reason.startsWith("RESOLUTION_") || reason.startsWith("MIRAGE_")).length;
  const refuse = reasons.length > 0;
  const confidence = refuse
    ? Math.max(0.55, Math.min(0.98, 0.62 + failedChecks * 0.08 + semanticFailures * 0.06))
    : sideInversion
      ? 0.82
      : 0.91;

  return {
    verdict: refuse ? "REFUSE" : "ROUTE",
    confidence: Number(confidence.toFixed(2)),
    reasons: sortReasonsBySeverity(reasons),
    checks: {
      threshold,
      closeDate,
      underlying,
      resolutionSource,
      sideInversion
    }
  };
}
