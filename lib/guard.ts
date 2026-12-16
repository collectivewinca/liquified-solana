import { JupiterClient } from "./jupiter";
import { optionalLlmRuleReasons } from "./llm";
import { resolvePair, type ResolvedPair } from "./mapping";
import { liquidityScore, orderbookDepthUsd } from "./orderbook";
import { alignedYesProbability, crossVenueSpread, normalizePricing } from "./prices";
import { sortReasonsBySeverity } from "./reasons";
import { loadRegistryEntries } from "./registry";
import { compareVenueRules } from "./rules";
import { canonicalJson, evidenceHash, sha256Hex } from "./hash";
import { buildCoinGeckoReference, getCoinGeckoReferenceSnapshot, selectCoinGeckoReferenceAttestation } from "./coingecko";
import { readAttestations, readReferenceSnapshot, readVerdictCache, writeReferenceSnapshotIfChanged, writeVerdictCache } from "./state";
import type { CanonicalEvidence, GuardVerdict, RegistryEntry, Venue, VenueSnapshot } from "./types";

const CACHE_TTL_MS = Number(process.env.VERDICT_CACHE_TTL_MS || 10 * 60 * 1000);
const RULE_ENGINE_VERSION = "2026-12-07.rules-v3";

type MemoryCache = {
  generatedAtMs: number;
  registrySource: string;
  engineVersion: string;
  verdicts: GuardVerdict[];
};

const globalState = globalThis as typeof globalThis & { __liquifiedGuardCache?: MemoryCache };

function isoCloseTime(marketCloseTime: number | null | undefined, eventCloseTime: unknown): string | null {
  if (typeof marketCloseTime === "number" && Number.isFinite(marketCloseTime) && marketCloseTime > 0) {
    return new Date(marketCloseTime * 1000).toISOString();
  }
  if (typeof eventCloseTime === "string") {
    const parsed = Date.parse(eventCloseTime);
    if (Number.isFinite(parsed)) return new Date(parsed).toISOString();
  }
  return null;
}

function venueSnapshot(input: {
  venue: Venue;
  entry: RegistryEntry;
  resolved: ResolvedPair;
  orderbookDepth: number;
}): VenueSnapshot {
  const isKalshi = input.venue === "kalshi";
  const leg = isKalshi ? input.entry.kalshi : input.entry.polymarket;
  const event = isKalshi ? input.resolved.kalshiEvent : input.resolved.polymarketEvent;
  const market = isKalshi ? input.resolved.kalshiMarket : input.resolved.polymarketMarket;
  const registryRef = isKalshi ? leg?.ticker ?? "unknown" : leg?.slug ?? "unknown";
  const prices = normalizePricing(market?.pricing);
  return {
    venue: input.venue,
    registryRef,
    eventId: event?.eventId ?? null,
    marketId: market?.marketId ?? null,
    eventTitle: event?.metadata?.title ?? null,
    marketTitle: market?.title ?? null,
    status: market?.status ?? null,
    closeTime: isoCloseTime(market?.closeTime, event?.metadata?.closeTime),
    rules: [market?.rulesPrimary, market?.rulesSecondary].filter(Boolean).join("\n\n") || null,
    registryFraming: leg?.framing ?? "",
    registryResolution: leg?.resolution ?? "",
    sideInverted: leg?.side_inverted ?? false,
    prices,
    alignedYesProbability: alignedYesProbability(prices, leg?.side_inverted ?? false),
    orderbookDepthUsd: input.orderbookDepth,
    unavailableReason: isKalshi ? input.resolved.errors.kalshi : input.resolved.errors.polymarket
  };
}

async function safeOrderbookDepth(client: JupiterClient, marketId: string | null | undefined, status: string | null | undefined): Promise<number> {
  if (!marketId || status !== "open") return 0;
  try {
    return orderbookDepthUsd(await client.getOrderbook(marketId));
  } catch {
    return 0;
  }
}

function rulesHash(rules: string | null): string {
  return sha256Hex(rules ?? "unavailable");
}

async function verdictForEntry(client: JupiterClient, entry: RegistryEntry): Promise<GuardVerdict> {
  const generatedAt = new Date().toISOString();
  const resolved = await resolvePair(client, entry);
  const [kalshiDepth, polymarketDepth] = await Promise.all([
    safeOrderbookDepth(client, resolved.kalshiMarket?.marketId, resolved.kalshiMarket?.status),
    safeOrderbookDepth(client, resolved.polymarketMarket?.marketId, resolved.polymarketMarket?.status)
  ]);
  const kalshi = venueSnapshot({ venue: "kalshi", entry, resolved, orderbookDepth: kalshiDepth });
  const polymarket = venueSnapshot({ venue: "polymarket", entry, resolved, orderbookDepth: polymarketDepth });

  const dataReasons = [kalshi.unavailableReason, polymarket.unavailableReason].filter((reason): reason is string => Boolean(reason));
  const missingPriceReasons: string[] = [];
  if (kalshi.eventId && kalshi.prices.yesProbability === null) missingPriceReasons.push("NO_DATA: Kalshi market has no usable YES price on Jupiter.");
  if (polymarket.eventId && polymarket.prices.yesProbability === null) missingPriceReasons.push("NO_DATA: Polymarket market has no usable YES price on Jupiter.");
  if (kalshi.eventId && !kalshi.rules) missingPriceReasons.push("NO_DATA: Kalshi rules text was unavailable.");
  if (polymarket.eventId && !polymarket.rules) missingPriceReasons.push("NO_DATA: Polymarket rules text was unavailable.");

  const comparison = compareVenueRules(kalshi, polymarket);
  const llmReasons = kalshi.rules && polymarket.rules ? await optionalLlmRuleReasons(kalshi.rules, polymarket.rules) : [];
  const reasons = sortReasonsBySeverity([...dataReasons, ...missingPriceReasons, ...comparison.reasons, ...llmReasons]);
  const hasNoData = dataReasons.length > 0 || missingPriceReasons.length > 0;
  const verdict = hasNoData || comparison.verdict === "REFUSE" || llmReasons.length > 0 ? "REFUSE" : "ROUTE";
  const dataStatus = dataReasons.length > 0 ? "unresolved" : missingPriceReasons.length > 0 ? "partial" : "ok";
  const confidence = verdict === "REFUSE" ? Math.max(comparison.confidence, hasNoData ? 0.94 : 0) : comparison.confidence;

  const evidence: CanonicalEvidence = {
    pairId: entry.id,
    kalshiEventId: kalshi.eventId,
    polymarketEventId: polymarket.eventId,
    kalshiRulesHash: rulesHash(kalshi.rules),
    polymarketRulesHash: rulesHash(polymarket.rules),
    verdict,
    reasons,
    timestamp: generatedAt
  };

  return {
    id: entry.id,
    title: entry.title,
    generatedAt,
    verdict,
    confidence: Number(confidence.toFixed(2)),
    dataStatus,
    reasons,
    venues: { kalshi, polymarket },
    spread: crossVenueSpread(kalshi.alignedYesProbability, polymarket.alignedYesProbability),
    liquidityScore: liquidityScore(kalshi.orderbookDepthUsd + polymarket.orderbookDepthUsd),
    evidenceHash: evidenceHash(evidence),
    evidence,
    attestation: null
  };
}

function isFresh(generatedAtMs: number): boolean {
  return Date.now() - generatedAtMs < CACHE_TTL_MS;
}

async function decorateVerdicts(
  verdicts: GuardVerdict[],
  options: { persistReferenceSnapshot?: boolean; includeCoinGeckoReference?: boolean } = {}
): Promise<GuardVerdict[]> {
  const attestations = await readAttestations();
  if (options.includeCoinGeckoReference === false) {
    return verdicts.map((verdict) => ({
      ...verdict,
      attestation: attestations[verdict.evidenceHash] ?? null,
      coinGeckoReference: null
    }));
  }
  const referenceResult = await getCoinGeckoReferenceSnapshot();
  if (options.persistReferenceSnapshot !== false) await writeReferenceSnapshotIfChanged(referenceResult.snapshot);
  const persistedSnapshot = (await readReferenceSnapshot()) ?? referenceResult.snapshot;
  const referenceAttestation = selectCoinGeckoReferenceAttestation(attestations, persistedSnapshot);
  return verdicts.map((verdict) => ({
    ...verdict,
    attestation: attestations[verdict.evidenceHash] ?? null,
    coinGeckoReference: buildCoinGeckoReference({
      entry: {
        id: verdict.id,
        kalshi: {
          framing: verdict.venues.kalshi.registryFraming,
          resolution: verdict.venues.kalshi.registryResolution
        },
        polymarket: {
          framing: verdict.venues.polymarket.registryFraming,
          resolution: verdict.venues.polymarket.registryResolution
        }
      },
      snapshot: referenceResult.snapshot,
      sourceStatus: referenceResult.sourceStatus,
      sourceError: referenceResult.sourceError,
      attestation: referenceAttestation
    })
  }));
}

function sameVerdictEvidence(left: CanonicalEvidence, right: CanonicalEvidence): boolean {
  return canonicalJson({ ...left, timestamp: "" }) === canonicalJson({ ...right, timestamp: "" });
}

export async function computeVerdicts(): Promise<{ generatedAt: string; registrySource: string; verdicts: GuardVerdict[] }> {
  const client = new JupiterClient();
  const registry = await loadRegistryEntries();
  const previous = await readVerdictCache();
  const previousEvidence = new Map((previous?.verdicts ?? []).map((verdict) => [verdict.id, verdict.evidence]));
  const verdicts: GuardVerdict[] = [];
  for (const entry of registry.entries) {
    const verdict = await verdictForEntry(client, entry);
    const priorEvidence = previousEvidence.get(verdict.id);
    if (priorEvidence && sameVerdictEvidence(priorEvidence, verdict.evidence)) {
      verdict.evidence = priorEvidence;
      verdict.evidenceHash = evidenceHash(priorEvidence);
    }
    verdicts.push(verdict);
  }
  const generatedAt = new Date().toISOString();
  const cache = { generatedAt, registrySource: registry.source, engineVersion: RULE_ENGINE_VERSION, verdicts };
  await writeVerdictCache(cache);
  return cache;
}

export async function getVerdicts(options: { refresh?: boolean; persistReferenceSnapshot?: boolean; includeCoinGeckoReference?: boolean } = {}): Promise<{ generatedAt: string; registrySource: string; verdicts: GuardVerdict[] }> {
  if (
    !options.refresh &&
    globalState.__liquifiedGuardCache &&
    globalState.__liquifiedGuardCache.engineVersion === RULE_ENGINE_VERSION &&
    isFresh(globalState.__liquifiedGuardCache.generatedAtMs)
  ) {
    return {
      generatedAt: new Date(globalState.__liquifiedGuardCache.generatedAtMs).toISOString(),
      registrySource: globalState.__liquifiedGuardCache.registrySource,
      verdicts: await decorateVerdicts(globalState.__liquifiedGuardCache.verdicts, options)
    };
  }

  if (!options.refresh) {
    const disk = await readVerdictCache();
    if (disk && disk.engineVersion === RULE_ENGINE_VERSION && Date.now() - Date.parse(disk.generatedAt) < CACHE_TTL_MS) {
      globalState.__liquifiedGuardCache = {
        generatedAtMs: Date.parse(disk.generatedAt),
        registrySource: disk.registrySource,
        engineVersion: RULE_ENGINE_VERSION,
        verdicts: disk.verdicts
      };
      return { ...disk, verdicts: await decorateVerdicts(disk.verdicts, options) };
    }
  }

  const fresh = await computeVerdicts();
  globalState.__liquifiedGuardCache = {
    generatedAtMs: Date.parse(fresh.generatedAt),
    registrySource: fresh.registrySource,
    engineVersion: RULE_ENGINE_VERSION,
    verdicts: fresh.verdicts
  };
  return { ...fresh, verdicts: await decorateVerdicts(fresh.verdicts, options) };
}

export async function getVerdict(id: string): Promise<GuardVerdict | null> {
  const result = await getVerdicts();
  return result.verdicts.find((verdict) => verdict.id === id) ?? null;
}
