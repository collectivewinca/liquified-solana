import "server-only";
import fallbackSnapshotJson from "@/data/coingecko-reference-snapshot.json";
import { canonicalJson, sha256Hex } from "./hash";
import type {
  AttestationInfo,
  CoinGeckoReference,
  CoinGeckoReferenceSnapshot,
  CoinGeckoSpotReference,
  ReferenceAssetId,
  SolanaDexReference,
  Venue,
  VenueThresholdReference
} from "./types";

export const COINGECKO_API_BASE = "https://api.coingecko.com/api/v3";
export const GECKOTERMINAL_API_BASE = "https://api.geckoterminal.com/api/v2";
export const MIN_REFERENCE_CACHE_TTL_MS = 60_000;
export const DEFAULT_REFERENCE_CACHE_TTL_MS = 5 * 60_000;
export const DEFAULT_REFERENCE_BACKOFF_MS = 60_000;
export const DEFAULT_REFERENCE_TIMEOUT_MS = 10_000;
export const DEFAULT_DIVERGENCE_PCT = 1;
export const COINGECKO_ATTRIBUTION = { label: "Data from CoinGecko", url: "https://www.coingecko.com/" } as const;
export const GECKOTERMINAL_ATTRIBUTION = { label: "GeckoTerminal", url: "https://www.geckoterminal.com/" } as const;

export const PRICE_THRESHOLD_PAIR_ASSETS: Record<string, ReferenceAssetId> = {
  liq_btc_100k_2026: "bitcoin",
  liq_btc_150k_2026: "bitcoin",
  liq_btc_200k_2026: "bitcoin",
  liq_eth_4k_2026: "ethereum",
  liq_eth_5k_2026: "ethereum"
};

export const SOLANA_WRAPPED_TOKENS: Record<ReferenceAssetId, { symbol: string; address: string }> = {
  bitcoin: { symbol: "cbBTC", address: "cbbtcf3aa214zXHbiAZQwf4122FBYbraNdFqgw4iMij" },
  ethereum: { symbol: "WETH", address: "7vfCXTUXx5WJV5JADk17DUJ4ksgau7utNKj4b963voxs" }
};

type FetchLike = typeof fetch;
type ServiceName = "coingecko" | "geckoterminal";

type CacheEntry = {
  expiresAt: number;
  value: unknown;
};

export class ReferenceApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly service: ServiceName
  ) {
    super(message);
    this.name = "ReferenceApiError";
  }
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
}

function numberOrNull(value: unknown): number | null {
  const parsed = typeof value === "number" ? value : typeof value === "string" ? Number(value) : Number.NaN;
  return Number.isFinite(parsed) ? parsed : null;
}

function stringOrNull(value: unknown): string | null {
  return typeof value === "string" && value ? value : null;
}

export function parseCoinGeckoMarkets(input: unknown): Record<ReferenceAssetId, CoinGeckoSpotReference> {
  const rows = Array.isArray(input) ? input : [];
  const empty = (assetId: ReferenceAssetId): CoinGeckoSpotReference => ({
    coingeckoId: assetId,
    symbol: assetId === "bitcoin" ? "BTC" : "ETH",
    spotUsd: null,
    high24hUsd: null,
    low24hUsd: null,
    highSinceJan1Usd: null,
    lastUpdated: null
  });
  const parsed: Record<ReferenceAssetId, CoinGeckoSpotReference> = {
    bitcoin: empty("bitcoin"),
    ethereum: empty("ethereum")
  };
  for (const row of rows) {
    const item = asRecord(row);
    const id = item?.id;
    if (id !== "bitcoin" && id !== "ethereum") continue;
    parsed[id] = {
      coingeckoId: id,
      symbol: id === "bitcoin" ? "BTC" : "ETH",
      spotUsd: numberOrNull(item?.current_price),
      high24hUsd: numberOrNull(item?.high_24h),
      low24hUsd: numberOrNull(item?.low_24h),
      highSinceJan1Usd: null,
      lastUpdated: stringOrNull(item?.last_updated)
    };
  }
  return parsed;
}

export function parseCoinGeckoMarketChartHigh(input: unknown): number | null {
  const body = asRecord(input);
  const prices = Array.isArray(body?.prices) ? body.prices : [];
  let highest: number | null = null;
  for (const point of prices) {
    if (!Array.isArray(point)) continue;
    const price = numberOrNull(point[1]);
    if (price !== null && (highest === null || price > highest)) highest = price;
  }
  return highest;
}

function tokenAddressFromPoolTokenId(id: unknown): string | null {
  if (typeof id !== "string") return null;
  const separator = id.indexOf("_");
  return separator >= 0 ? id.slice(separator + 1) : id;
}

export function parseGeckoTerminalPools(input: unknown, tokenSymbol: string, tokenAddress: string): SolanaDexReference | null {
  const body = asRecord(input);
  const rows = Array.isArray(body?.data) ? body.data : [];
  let best: Record<string, unknown> | null = null;
  let bestReserve = -1;
  for (const row of rows) {
    const pool = asRecord(row);
    if (!pool) continue;
    const relationships = asRecord(pool.relationships);
    const baseToken = asRecord(asRecord(relationships?.base_token)?.data);
    const quoteToken = asRecord(asRecord(relationships?.quote_token)?.data);
    const baseAddress = tokenAddressFromPoolTokenId(baseToken?.id);
    const quoteAddress = tokenAddressFromPoolTokenId(quoteToken?.id);
    if (baseAddress !== tokenAddress && quoteAddress !== tokenAddress) continue;
    const attributes = asRecord(pool.attributes);
    const reserve = numberOrNull(attributes?.reserve_in_usd) ?? 0;
    if (!best || reserve > bestReserve) {
      best = pool;
      bestReserve = reserve;
    }
  }
  if (!best) return null;
  const attributes = asRecord(best.attributes);
  const relationships = asRecord(best.relationships);
  const baseToken = asRecord(asRecord(relationships?.base_token)?.data);
  const dex = asRecord(asRecord(relationships?.dex)?.data);
  const isBase = tokenAddressFromPoolTokenId(baseToken?.id) === tokenAddress;
  const price = numberOrNull(isBase ? attributes?.base_token_price_usd ?? attributes?.token_price_usd : attributes?.quote_token_price_usd);
  return {
    tokenSymbol,
    tokenAddress,
    poolAddress: stringOrNull(attributes?.address),
    poolName: stringOrNull(attributes?.name),
    dexId: stringOrNull(dex?.id),
    priceUsd: price,
    reserveUsd: numberOrNull(attributes?.reserve_in_usd)
  };
}

export function extractThresholdUsd(text: string | null | undefined): number | null {
  if (!text) return null;
  const match = text.match(/\$\s*(\d[\d,]*(?:\.\d+)?)\s*([kKmM])?/);
  if (!match) return null;
  const base = Number(match[1].replaceAll(",", ""));
  if (!Number.isFinite(base)) return null;
  const suffix = match[2]?.toLowerCase();
  const multiplier = suffix === "k" ? 1_000 : suffix === "m" ? 1_000_000 : 1;
  return base * multiplier;
}

export function divergencePercent(spotUsd: number | null, dexUsd: number | null): number | null {
  if (spotUsd === null || dexUsd === null || spotUsd <= 0) return null;
  return (Math.abs(dexUsd - spotUsd) / spotUsd) * 100;
}

export function hasDivergence(spotUsd: number | null, dexUsd: number | null, thresholdPct: number): boolean {
  const pct = divergencePercent(spotUsd, dexUsd);
  return pct !== null && pct > thresholdPct;
}

export function coinGeckoReferenceSnapshotHash(snapshot: CoinGeckoReferenceSnapshot): string {
  return sha256Hex(canonicalJson(snapshot));
}

export function isCoinGeckoReferenceAttestation(attestation: AttestationInfo | null | undefined): boolean {
  return attestation?.kind === "coingecko-reference" || Boolean(attestation?.referenceSnapshot);
}

export function latestCoinGeckoReferenceAttestation(attestations: Record<string, AttestationInfo>): AttestationInfo | null {
  return Object.values(attestations)
    .filter(isCoinGeckoReferenceAttestation)
    .sort((left, right) => Date.parse(right.attestedAt) - Date.parse(left.attestedAt))[0] ?? null;
}

export function selectCoinGeckoReferenceAttestation(
  attestations: Record<string, AttestationInfo>,
  persistedSnapshot: CoinGeckoReferenceSnapshot
): AttestationInfo | null {
  const exact = attestations[coinGeckoReferenceSnapshotHash(persistedSnapshot)];
  if (isCoinGeckoReferenceAttestation(exact)) return exact;
  return latestCoinGeckoReferenceAttestation(attestations);
}

export function fallbackCoinGeckoReferenceSnapshot(): CoinGeckoReferenceSnapshot {
  return fallbackSnapshotJson as unknown as CoinGeckoReferenceSnapshot;
}

function normalizeResolutionText(text: string): string {
  return text.toLowerCase().replace(/\s+/g, " ").trim();
}

function venueThresholdReference(
  venue: Venue,
  framing: string | undefined,
  resolution: string | undefined,
  spotUsd: number | null
): VenueThresholdReference {
  const thresholdUsd = extractThresholdUsd(framing);
  const distanceUsd = thresholdUsd !== null && spotUsd !== null ? thresholdUsd - spotUsd : null;
  return {
    venue,
    thresholdUsd,
    distanceUsd,
    distancePctOfSpot: distanceUsd !== null && spotUsd !== null && spotUsd > 0 ? (distanceUsd / spotUsd) * 100 : null,
    resolutionText: resolution ?? ""
  };
}

export interface ReferenceRegistryEntry {
  id: string;
  kalshi: { framing?: string; resolution?: string } | null;
  polymarket: { framing?: string; resolution?: string } | null;
}

export function buildCoinGeckoReference(input: {
  entry: ReferenceRegistryEntry;
  snapshot: CoinGeckoReferenceSnapshot;
  sourceStatus: "live" | "fallback-snapshot";
  sourceError?: string | null;
  divergenceThresholdPct?: number;
  attestation?: AttestationInfo | null;
}): CoinGeckoReference | null {
  const assetId = PRICE_THRESHOLD_PAIR_ASSETS[input.entry.id];
  if (!assetId) return null;
  const asset = input.snapshot.assets[assetId];
  if (!asset) return null;
  const thresholdPct = input.divergenceThresholdPct ?? configuredDivergenceThresholdPct();
  const spot = asset.coingecko;
  const dex = asset.dex;
  const divergencePct = divergencePercent(spot.spotUsd, dex?.priceUsd ?? null);
  const kalshiResolution = input.entry.kalshi?.resolution ?? "";
  const polymarketResolution = input.entry.polymarket?.resolution ?? "";
  const sourcesDiffer = normalizeResolutionText(kalshiResolution) !== normalizeResolutionText(polymarketResolution);
  const snapshotHash = coinGeckoReferenceSnapshotHash(input.snapshot);
  const attestation = input.attestation ?? null;
  const attestationSnapshotStatus = !attestation
    ? null
    : attestation.referenceSnapshot && coinGeckoReferenceSnapshotHash(attestation.referenceSnapshot) === snapshotHash
      ? "current"
      : "latest";
  return {
    pairId: input.entry.id,
    assetId,
    symbol: spot.symbol,
    generatedAt: input.snapshot.generatedAt,
    sourceStatus: input.sourceStatus,
    sourceError: input.sourceError ?? null,
    spot,
    dex,
    divergencePct,
    divergenceThresholdPct: thresholdPct,
    divergenceFlag: divergencePct !== null && divergencePct > thresholdPct,
    thresholds: {
      kalshi: venueThresholdReference("kalshi", input.entry.kalshi?.framing, kalshiResolution, spot.spotUsd),
      polymarket: venueThresholdReference("polymarket", input.entry.polymarket?.framing, polymarketResolution, spot.spotUsd)
    },
    resolutionSourcesDiffer: sourcesDiffer,
    resolutionSourceNote: sourcesDiffer
      ? `Resolution sources differ in the registry. Kalshi: ${kalshiResolution}. Polymarket: ${polymarketResolution}.`
      : null,
    snapshotHash,
    attribution: {
      coingecko: COINGECKO_ATTRIBUTION,
      geckoTerminal: GECKOTERMINAL_ATTRIBUTION
    },
    attestation,
    attestationSnapshotStatus
  };
}

function nonEmptySetting(value: string | undefined): string | undefined {
  const trimmed = value?.trim();
  return trimmed ? trimmed : undefined;
}

export function configuredDivergenceThresholdPct(): number {
  const raw = nonEmptySetting(process.env.COINGECKO_REFERENCE_DIVERGENCE_PCT);
  if (!raw) return DEFAULT_DIVERGENCE_PCT;
  const configured = Number(raw);
  return Number.isFinite(configured) && configured >= 0 ? configured : DEFAULT_DIVERGENCE_PCT;
}

export interface ReferenceClientOptions {
  fetcher?: FetchLike;
  cacheTtlMs?: number;
  backoffMs?: number;
  timeoutMs?: number;
  coingeckoBaseUrl?: string;
  geckoTerminalBaseUrl?: string;
  now?: () => number;
}

export class CoinGeckoReferenceClient {
  private readonly fetcher: FetchLike;
  private readonly cacheTtlMs: number;
  private readonly backoffMs: number;
  private readonly timeoutMs: number;
  private readonly coingeckoBaseUrl: string;
  private readonly geckoTerminalBaseUrl: string;
  private readonly now: () => number;
  private readonly responseCache = new Map<string, CacheEntry>();
  private readonly backoffUntil: Record<ServiceName, number> = { coingecko: 0, geckoterminal: 0 };
  private snapshotCache: { expiresAt: number; snapshot: CoinGeckoReferenceSnapshot } | null = null;
  private snapshotInFlight: Promise<CoinGeckoReferenceSnapshot> | null = null;

  constructor(options: ReferenceClientOptions = {}) {
    this.fetcher = options.fetcher ?? fetch;
    const configuredTtl = Number(process.env.COINGECKO_REFERENCE_CACHE_TTL_MS);
    const defaultTtl = Number.isFinite(configuredTtl) && configuredTtl > 0 ? configuredTtl : DEFAULT_REFERENCE_CACHE_TTL_MS;
    this.cacheTtlMs = Math.max(MIN_REFERENCE_CACHE_TTL_MS, options.cacheTtlMs ?? defaultTtl);
    this.backoffMs = options.backoffMs ?? DEFAULT_REFERENCE_BACKOFF_MS;
    this.timeoutMs = options.timeoutMs ?? DEFAULT_REFERENCE_TIMEOUT_MS;
    this.coingeckoBaseUrl = nonEmptySetting(options.coingeckoBaseUrl) ?? nonEmptySetting(process.env.COINGECKO_API_BASE) ?? COINGECKO_API_BASE;
    this.geckoTerminalBaseUrl = nonEmptySetting(options.geckoTerminalBaseUrl) ?? nonEmptySetting(process.env.GECKOTERMINAL_API_BASE) ?? GECKOTERMINAL_API_BASE;
    this.now = options.now ?? Date.now;
  }

  private pruneResponseCache() {
    const now = this.now();
    for (const [key, entry] of this.responseCache.entries()) {
      if (entry.expiresAt <= now) this.responseCache.delete(key);
    }
  }

  private async getJson<T>(service: ServiceName, url: string): Promise<T> {
    this.pruneResponseCache();
    const cacheKey = `${service}:${url}`;
    const cached = this.responseCache.get(cacheKey);
    if (cached && cached.expiresAt > this.now()) return cached.value as T;
    if (this.backoffUntil[service] > this.now()) {
      throw new ReferenceApiError(`${service} rate-limit backoff is active`, 429, service);
    }
    const headers: Record<string, string> = { accept: "application/json" };
    if (service === "coingecko" && process.env.COINGECKO_DEMO_API_KEY) {
      headers["x-cg-demo-api-key"] = process.env.COINGECKO_DEMO_API_KEY;
    }
    const response = await this.fetcher(url, { headers, cache: "no-store", signal: AbortSignal.timeout(this.timeoutMs) });
    if (response.status === 429) {
      this.backoffUntil[service] = this.now() + this.backoffMs;
      throw new ReferenceApiError(`${service} returned HTTP 429`, 429, service);
    }
    if (!response.ok) {
      throw new ReferenceApiError(`${service} returned HTTP ${response.status}`, response.status, service);
    }
    const value = (await response.json()) as T;
    this.responseCache.set(cacheKey, { expiresAt: this.now() + this.cacheTtlMs, value });
    return value;
  }

  private async marketChartHigh(assetId: ReferenceAssetId, fromUnix: number, toUnix: number): Promise<number | null> {
    try {
      const body = await this.getJson<unknown>(
        "coingecko",
        `${this.coingeckoBaseUrl}/coins/${assetId}/market_chart/range?vs_currency=usd&from=${fromUnix}&to=${toUnix}`
      );
      return parseCoinGeckoMarketChartHigh(body);
    } catch {
      return null;
    }
  }

  async fetchSnapshot(): Promise<CoinGeckoReferenceSnapshot> {
    if (this.snapshotCache && this.snapshotCache.expiresAt > this.now()) return this.snapshotCache.snapshot;
    if (!this.snapshotInFlight) {
      this.snapshotInFlight = this.fetchSnapshotUncached().finally(() => {
        this.snapshotInFlight = null;
      });
    }
    return this.snapshotInFlight;
  }

  private async fetchSnapshotUncached(): Promise<CoinGeckoReferenceSnapshot> {
    const marketsBody = await this.getJson<unknown>(
      "coingecko",
      `${this.coingeckoBaseUrl}/coins/markets?vs_currency=usd&ids=bitcoin,ethereum&price_change_percentage=24h`
    );
    const spot = parseCoinGeckoMarkets(marketsBody);
    const nowUnix = Math.floor(this.now() / 1000);
    const yearStartUnix = Math.floor(Date.UTC(new Date(this.now()).getUTCFullYear(), 0, 1) / 1000);
    const [bitcoinHigh, ethereumHigh, bitcoinPoolsBody, ethereumPoolsBody] = await Promise.all([
      this.marketChartHigh("bitcoin", yearStartUnix, nowUnix),
      this.marketChartHigh("ethereum", yearStartUnix, nowUnix),
      this.getJson<unknown>(
        "geckoterminal",
        `${this.geckoTerminalBaseUrl}/networks/solana/tokens/${SOLANA_WRAPPED_TOKENS.bitcoin.address}/pools?page=1`
      ),
      this.getJson<unknown>(
        "geckoterminal",
        `${this.geckoTerminalBaseUrl}/networks/solana/tokens/${SOLANA_WRAPPED_TOKENS.ethereum.address}/pools?page=1`
      )
    ]);
    spot.bitcoin.highSinceJan1Usd = bitcoinHigh;
    spot.ethereum.highSinceJan1Usd = ethereumHigh;
    const bitcoinDex = parseGeckoTerminalPools(bitcoinPoolsBody, SOLANA_WRAPPED_TOKENS.bitcoin.symbol, SOLANA_WRAPPED_TOKENS.bitcoin.address);
    const ethereumDex = parseGeckoTerminalPools(ethereumPoolsBody, SOLANA_WRAPPED_TOKENS.ethereum.symbol, SOLANA_WRAPPED_TOKENS.ethereum.address);
    if (
      spot.bitcoin.spotUsd === null ||
      spot.ethereum.spotUsd === null ||
      !bitcoinDex ||
      bitcoinDex.priceUsd === null ||
      !ethereumDex ||
      ethereumDex.priceUsd === null
    ) {
      throw new ReferenceApiError("reference API response was incomplete", 502, "coingecko");
    }
    const snapshot: CoinGeckoReferenceSnapshot = {
      generatedAt: new Date(this.now()).toISOString(),
      assets: {
        bitcoin: {
          coingecko: spot.bitcoin,
          dex: bitcoinDex
        },
        ethereum: {
          coingecko: spot.ethereum,
          dex: ethereumDex
        }
      }
    };
    this.snapshotCache = { expiresAt: this.now() + this.cacheTtlMs, snapshot };
    return snapshot;
  }
}

const globalReferenceState = globalThis as typeof globalThis & { __liquifiedCoinGeckoReferenceClient?: CoinGeckoReferenceClient };

export function defaultCoinGeckoReferenceClient(): CoinGeckoReferenceClient {
  if (!globalReferenceState.__liquifiedCoinGeckoReferenceClient) {
    globalReferenceState.__liquifiedCoinGeckoReferenceClient = new CoinGeckoReferenceClient();
  }
  return globalReferenceState.__liquifiedCoinGeckoReferenceClient;
}

export async function getCoinGeckoReferenceSnapshot(client = defaultCoinGeckoReferenceClient()): Promise<{
  snapshot: CoinGeckoReferenceSnapshot;
  sourceStatus: "live" | "fallback-snapshot";
  sourceError: string | null;
}> {
  try {
    return { snapshot: await client.fetchSnapshot(), sourceStatus: "live", sourceError: null };
  } catch (error) {
    return {
      snapshot: fallbackCoinGeckoReferenceSnapshot(),
      sourceStatus: "fallback-snapshot",
      sourceError: error instanceof Error ? error.message : String(error)
    };
  }
}
