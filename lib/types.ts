export type Venue = "kalshi" | "polymarket";
export type Verdict = "ROUTE" | "REFUSE";

export interface RegistryLeg {
  ticker: string | null;
  slug: string | null;
  framing: string;
  resolution: string;
  side_inverted: boolean;
}

export interface RegistryEntry {
  id: string;
  title: string;
  kind: string;
  kalshi: RegistryLeg | null;
  polymarket: RegistryLeg | null;
}

export interface JupiterPricing {
  buyYesPriceUsd?: number | null;
  sellYesPriceUsd?: number | null;
  buyNoPriceUsd?: number | null;
  sellNoPriceUsd?: number | null;
  volume?: number | null;
}

export interface JupiterMarket {
  provider?: string;
  marketId: string;
  status?: string | null;
  result?: string | null;
  title?: string | null;
  openTime?: number | null;
  closeTime?: number | null;
  rulesPrimary?: string | null;
  rulesSecondary?: string | null;
  resolveAt?: string | null;
  pricing?: JupiterPricing | null;
}

export interface JupiterEvent {
  eventId: string;
  isActive?: boolean;
  category?: string;
  metadata?: {
    slug?: string;
    title?: string;
    series?: string;
    subtitle?: string;
    closeTime?: string;
    [key: string]: unknown;
  };
  markets?: JupiterMarket[];
  closeCondition?: string;
  rulesPdf?: string;
}

export type OrderbookLevel = [price: number | string, quantity: number | string];

export interface JupiterOrderbook {
  yes?: OrderbookLevel[];
  no?: OrderbookLevel[];
  yes_dollars?: OrderbookLevel[];
  no_dollars?: OrderbookLevel[];
  [key: string]: unknown;
}

export interface NormalizedPrices {
  yesProbability: number | null;
  noProbability: number | null;
  yesBid: number | null;
  yesAsk: number | null;
  noBid: number | null;
  noAsk: number | null;
}

export interface VenueSnapshot {
  venue: Venue;
  registryRef: string;
  eventId: string | null;
  marketId: string | null;
  eventTitle: string | null;
  marketTitle: string | null;
  status: string | null;
  closeTime: string | null;
  rules: string | null;
  registryFraming: string;
  registryResolution: string;
  sideInverted: boolean;
  prices: NormalizedPrices;
  alignedYesProbability: number | null;
  orderbookDepthUsd: number;
  unavailableReason: string | null;
}

export interface ComparisonResult {
  verdict: Verdict;
  confidence: number;
  reasons: string[];
  checks: {
    threshold: boolean | null;
    closeDate: boolean | null;
    underlying: boolean | null;
    resolutionSource: boolean | null;
    sideInversion: boolean;
  };
}

export interface AttestationInfo {
  signature: string;
  explorerUrl: string;
  slot?: number;
  attestedAt: string;
  kind?: "verdict" | "coingecko-reference";
  evidence?: CanonicalEvidence;
  referenceSnapshot?: CoinGeckoReferenceSnapshot;
}

export type ReferenceAssetId = "bitcoin" | "ethereum";

export interface CoinGeckoSpotReference {
  coingeckoId: ReferenceAssetId;
  symbol: "BTC" | "ETH";
  spotUsd: number | null;
  high24hUsd: number | null;
  low24hUsd: number | null;
  highSinceJan1Usd: number | null;
  lastUpdated: string | null;
}

export interface SolanaDexReference {
  tokenSymbol: string;
  tokenAddress: string;
  poolAddress: string | null;
  poolName: string | null;
  dexId: string | null;
  priceUsd: number | null;
  reserveUsd: number | null;
}

export interface CoinGeckoReferenceAsset {
  coingecko: CoinGeckoSpotReference;
  dex: SolanaDexReference | null;
}

export interface CoinGeckoReferenceSnapshot {
  generatedAt: string;
  assets: Record<ReferenceAssetId, CoinGeckoReferenceAsset>;
}

export interface VenueThresholdReference {
  venue: Venue;
  thresholdUsd: number | null;
  distanceUsd: number | null;
  distancePctOfSpot: number | null;
  resolutionText: string;
}

export interface CoinGeckoReference {
  pairId: string;
  assetId: ReferenceAssetId;
  symbol: "BTC" | "ETH";
  generatedAt: string;
  sourceStatus: "live" | "fallback-snapshot";
  sourceError: string | null;
  spot: CoinGeckoSpotReference;
  dex: SolanaDexReference | null;
  divergencePct: number | null;
  divergenceThresholdPct: number;
  divergenceFlag: boolean;
  thresholds: {
    kalshi: VenueThresholdReference;
    polymarket: VenueThresholdReference;
  };
  resolutionSourcesDiffer: boolean;
  resolutionSourceNote: string | null;
  snapshotHash: string;
  attribution: {
    coingecko: { label: "Data from CoinGecko"; url: string };
    geckoTerminal: { label: "GeckoTerminal"; url: string };
  };
  attestation: AttestationInfo | null;
  attestationSnapshotStatus: "current" | "latest" | null;
}

export interface GuardVerdict {
  id: string;
  title: string;
  generatedAt: string;
  verdict: Verdict;
  confidence: number;
  dataStatus: "ok" | "partial" | "unresolved";
  reasons: string[];
  venues: {
    kalshi: VenueSnapshot;
    polymarket: VenueSnapshot;
  };
  spread: number | null;
  liquidityScore: number | null;
  evidenceHash: string;
  evidence: CanonicalEvidence;
  attestation: AttestationInfo | null;
  coinGeckoReference?: CoinGeckoReference | null;
}

export interface CanonicalEvidence {
  pairId: string;
  kalshiEventId: string | null;
  polymarketEventId: string | null;
  kalshiRulesHash: string;
  polymarketRulesHash: string;
  verdict: Verdict;
  reasons: string[];
  timestamp: string;
}
