import mappingSnapshot from "@/data/jupiter-mapping-snapshot.json";
import { extractCurrencyThresholds } from "./rules";
import type { JupiterClient } from "./jupiter";
import { isJupiterNotFound } from "./jupiter";
import type { JupiterEvent, JupiterMarket, RegistryEntry } from "./types";

export interface PairMapping {
  kalshiEventId: string | null;
  kalshiMarketId: string | null;
  polymarketEventId: string | null;
  polymarketMarketId: string | null;
}

type MappingSnapshot = {
  mappings: Record<string, PairMapping>;
};

export interface ResolvedPair {
  mapping: PairMapping;
  kalshiEvent: JupiterEvent | null;
  polymarketEvent: JupiterEvent | null;
  kalshiMarket: JupiterMarket | null;
  polymarketMarket: JupiterMarket | null;
  errors: {
    kalshi: string | null;
    polymarket: string | null;
  };
}

const snapshotMap = (mappingSnapshot as MappingSnapshot).mappings;

export function kalshiEventCandidates(ticker: string): string[] {
  const parts = ticker.split("-").filter(Boolean);
  const candidates: string[] = [];
  for (let length = parts.length; length >= 2; length -= 1) {
    candidates.push(parts.slice(0, length).join("-"));
  }
  return [...new Set(candidates)];
}

function words(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .split(" ")
    .filter(Boolean);
}

const STOP_WORDS = new Set(["will", "the", "a", "an", "by", "of", "in", "on", "to", "and", "or", "before", "after", "us"]);

function significantWords(text: string): string[] {
  return words(text).filter((word) => !STOP_WORDS.has(word));
}

export function polymarketSearchQueries(entry: RegistryEntry): string[] {
  const slug = entry.polymarket?.slug ?? "";
  const slugWords = slug.replaceAll("-", " ");
  const significant = significantWords(slugWords).join(" ");
  const queries = [slugWords, significant, entry.title, entry.polymarket?.framing ?? ""];
  return [...new Set(queries.map((query) => query.trim()).filter(Boolean))];
}

export function scorePolymarketCandidate(slug: string, candidate: JupiterEvent): number {
  const candidateSlug = candidate.metadata?.slug ?? "";
  if (candidateSlug === slug) return 1000;
  const wanted = new Set(significantWords(slug.replaceAll("-", " ")));
  const actual = new Set(significantWords(`${candidateSlug} ${candidate.metadata?.title ?? ""}`));
  let overlap = 0;
  for (const word of wanted) if (actual.has(word)) overlap += 2;
  if (candidate.eventId.startsWith("POLY-")) overlap += 1;
  return overlap;
}

function normalizeNumberLabel(value: number): string[] {
  return [value.toLocaleString("en-US"), String(value), `${Math.round(value / 1000)}k`, `${Math.round(value / 1000)},000`];
}

export function selectPolymarketMarket(event: JupiterEvent, entry: RegistryEntry, preferredMarketId?: string | null): JupiterMarket | null {
  const markets = event.markets ?? [];
  if (!markets.length) return null;
  if (preferredMarketId) {
    const exact = markets.find((market) => market.marketId === preferredMarketId);
    if (exact) return exact;
  }
  if (markets.length === 1) return markets[0];

  const slug = entry.polymarket?.slug ?? "";
  const framing = entry.polymarket?.framing ?? "";
  const thresholds = extractCurrencyThresholds(`${framing} ${entry.kalshi?.framing ?? ""}`);
  const eventSlug = event.metadata?.slug ?? "";
  const election = /presidential-election|election-exact-outcome/.test(slug) || /wins 2028|presidential/i.test(entry.title);
  const noCuts = /no-fed-rate-cuts/.test(slug);

  let best: { market: JupiterMarket; score: number } | null = null;
  for (const market of markets) {
    const title = market.title ?? "";
    const normalizedTitle = title.toLowerCase();
    let score = 0;
    if (election && normalizedTitle === "wins presidency") score += 100;
    if (noCuts && normalizedTitle.startsWith("0 ")) score += 100;
    for (const threshold of thresholds) {
      if (normalizeNumberLabel(threshold).some((label) => title.includes(label))) score += 60;
    }
    if (/december|dec/.test(slug) && /december|dec/.test(normalizedTitle)) score += 15;
    if (/2026/.test(slug) && /2026/.test(normalizedTitle)) score += 15;
    if (/2027/.test(slug) && /2027/.test(normalizedTitle)) score += 10;
    if (/\b(100k|150k)\b/.test(eventSlug) && /by december 31, 2026/.test(normalizedTitle)) score += 50;
    if (market.status === "open") score += 3;
    if (!best || score > best.score) best = { market, score };
  }
  return best && best.score > 0 ? best.market : markets[0];
}

export function selectKalshiMarket(event: JupiterEvent, ticker: string): JupiterMarket | null {
  const markets = event.markets ?? [];
  return markets.find((market) => market.marketId === ticker) ?? (markets.length === 1 ? markets[0] : null);
}

async function searchPolymarketEvent(client: JupiterClient, entry: RegistryEntry): Promise<JupiterEvent | null> {
  const seen = new Set<string>();
  const candidates: Array<{ event: JupiterEvent; score: number }> = [];
  for (const query of polymarketSearchQueries(entry).slice(0, 3)) {
    let results;
    try {
      results = await client.searchEvents(query, 8);
    } catch {
      continue;
    }
    for (const result of results) {
      if (!result.eventId.startsWith("POLY-")) continue;
      if (seen.has(result.eventId)) continue;
      seen.add(result.eventId);
      const score = scorePolymarketCandidate(entry.polymarket?.slug ?? "", result);
      if (score > 0) candidates.push({ event: result, score });
    }
    if (candidates.some((candidate) => candidate.score >= 8)) break;
  }
  candidates.sort((a, b) => b.score - a.score);
  for (const candidate of candidates.slice(0, 3)) {
    try {
      return await client.getEvent(candidate.event.eventId);
    } catch {
      // Try next search result.
    }
  }
  return null;
}

export function mappingForEntry(entry: RegistryEntry): PairMapping {
  return (
    snapshotMap[entry.id] ?? {
      kalshiEventId: null,
      kalshiMarketId: entry.kalshi?.ticker ?? null,
      polymarketEventId: null,
      polymarketMarketId: null
    }
  );
}

async function resolveKalshi(client: JupiterClient, entry: RegistryEntry, mapping: PairMapping) {
  const ticker = entry.kalshi?.ticker ?? "";
  const candidates = [...new Set([mapping.kalshiEventId, ...kalshiEventCandidates(ticker)].filter(Boolean))] as string[];
  for (const eventId of candidates) {
    try {
      const event = await client.getEvent(eventId);
      const market = selectKalshiMarket(event, ticker);
      return {
        event,
        market,
        eventId: event.eventId,
        marketId: market?.marketId ?? mapping.kalshiMarketId ?? ticker,
        error: market ? null : `NO_DATA: Kalshi market ${ticker} was not present in Jupiter event ${event.eventId}.`
      };
    } catch (error) {
      if (!isJupiterNotFound(error)) {
        return {
          event: null,
          market: null,
          eventId: null,
          marketId: mapping.kalshiMarketId ?? ticker,
          error: `NO_DATA: Kalshi Jupiter read failed: ${error instanceof Error ? error.message : String(error)}`
        };
      }
    }
  }
  return {
    event: null,
    market: null,
    eventId: null,
    marketId: mapping.kalshiMarketId ?? ticker,
    error: `NO_DATA: Kalshi ticker ${ticker} returned event_not_found on Jupiter.`
  };
}

async function resolvePolymarket(client: JupiterClient, entry: RegistryEntry, mapping: PairMapping) {
  let event: JupiterEvent | null = null;
  let usedEventId: string | null = null;
  if (mapping.polymarketEventId) {
    try {
      event = await client.getEvent(mapping.polymarketEventId);
      usedEventId = event.eventId;
    } catch (error) {
      if (!isJupiterNotFound(error)) {
        return {
          event: null,
          market: null,
          eventId: null,
          marketId: mapping.polymarketMarketId,
          error: `NO_DATA: Polymarket Jupiter read failed: ${error instanceof Error ? error.message : String(error)}`
        };
      }
    }
  }
  if (!event) {
    event = await searchPolymarketEvent(client, entry);
    usedEventId = event?.eventId ?? null;
  }
  if (!event) {
    return {
      event: null,
      market: null,
      eventId: null,
      marketId: mapping.polymarketMarketId,
      error: `NO_DATA: Polymarket slug ${entry.polymarket?.slug ?? "unknown"} was not found through Jupiter event search.`
    };
  }
  const market = selectPolymarketMarket(event, entry, mapping.polymarketMarketId);
  return {
    event,
    market,
    eventId: usedEventId,
    marketId: market?.marketId ?? mapping.polymarketMarketId,
    error: market ? null : `NO_DATA: no matching Polymarket market was present in Jupiter event ${event.eventId}.`
  };
}

export async function resolvePair(client: JupiterClient, entry: RegistryEntry): Promise<ResolvedPair> {
  const initial = mappingForEntry(entry);
  const [kalshi, polymarket] = await Promise.all([resolveKalshi(client, entry, initial), resolvePolymarket(client, entry, initial)]);
  return {
    mapping: {
      kalshiEventId: kalshi.eventId,
      kalshiMarketId: kalshi.marketId ?? null,
      polymarketEventId: polymarket.eventId,
      polymarketMarketId: polymarket.marketId ?? null
    },
    kalshiEvent: kalshi.event,
    polymarketEvent: polymarket.event,
    kalshiMarket: kalshi.market,
    polymarketMarket: polymarket.market,
    errors: {
      kalshi: kalshi.error,
      polymarket: polymarket.error
    }
  };
}
