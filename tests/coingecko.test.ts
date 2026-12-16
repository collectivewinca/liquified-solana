import { describe, expect, it } from "vitest";
import {
  COINGECKO_API_BASE,
  CoinGeckoReferenceClient,
  GECKOTERMINAL_API_BASE,
  PRICE_THRESHOLD_PAIR_ASSETS,
  SOLANA_WRAPPED_TOKENS,
  buildCoinGeckoReference,
  coinGeckoReferenceSnapshotHash,
  configuredDivergenceThresholdPct,
  divergencePercent,
  extractThresholdUsd,
  fallbackCoinGeckoReferenceSnapshot,
  getCoinGeckoReferenceSnapshot,
  hasDivergence,
  parseCoinGeckoMarketChartHigh,
  parseCoinGeckoMarkets,
  parseGeckoTerminalPools,
  selectCoinGeckoReferenceAttestation
} from "../lib/coingecko";
import { registryEntriesFromSnapshot } from "../lib/registry";
import marketsFixture from "./fixtures/coingecko-markets.json";
import marketChartFixture from "./fixtures/coingecko-market-chart.json";
import cbBtcPoolsFixture from "./fixtures/geckoterminal-cbbtc-pools.json";
import wethPoolsFixture from "./fixtures/geckoterminal-weth-pools.json";

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" }
  });
}

function fixtureFetcher(counter: { count: number }): typeof fetch {
  return (async (input: RequestInfo | URL) => {
    counter.count += 1;
    const url = String(input);
    if (url.includes("/coins/markets")) return jsonResponse(marketsFixture);
    if (url.includes("/market_chart/range")) return jsonResponse(marketChartFixture);
    if (url.includes(`/tokens/${SOLANA_WRAPPED_TOKENS.bitcoin.address}/pools`)) return jsonResponse(cbBtcPoolsFixture);
    if (url.includes(`/tokens/${SOLANA_WRAPPED_TOKENS.ethereum.address}/pools`)) return jsonResponse(wethPoolsFixture);
    throw new Error(`unexpected fixture URL: ${url}`);
  }) as typeof fetch;
}

describe("CoinGecko and GeckoTerminal fixture parsing", () => {
  it("parses CoinGecko spot and 24h high/low data", () => {
    const parsed = parseCoinGeckoMarkets(marketsFixture);
    expect(parsed.bitcoin.spotUsd).toBe(47243);
    expect(parsed.bitcoin.high24hUsd).toBe(48627);
    expect(parsed.bitcoin.low24hUsd).toBe(47134);
    expect(parsed.ethereum.spotUsd).toBe(1478.4);
  });

  it("parses the maximum price from a market_chart fixture", () => {
    expect(parseCoinGeckoMarketChartHigh(marketChartFixture)).toBe(130.25);
    expect(parseCoinGeckoMarketChartHigh({ prices: [] })).toBeNull();
  });

  it("selects the highest-reserve Solana pool and parses the wrapped-token price", () => {
    const parsed = parseGeckoTerminalPools(cbBtcPoolsFixture, "cbBTC", SOLANA_WRAPPED_TOKENS.bitcoin.address);
    expect(parsed?.priceUsd).toBeCloseTo(47227.5405297641);
    expect(parsed?.poolAddress).toBe("HxA6SKW5qA4o12fjVgTpXdq2YnZ5Zv1s7SB4FFomsyLM");
    expect(parsed?.dexId).toBe("orca");
  });
});

describe("reference client cache, backoff and fallback", () => {
  it("caches a complete snapshot for at least 60 seconds", async () => {
    const counter = { count: 0 };
    let now = Date.parse("2026-12-14T08:00:00.000Z");
    const client = new CoinGeckoReferenceClient({ fetcher: fixtureFetcher(counter), cacheTtlMs: 1, now: () => now });

    const first = await client.fetchSnapshot();
    expect(counter.count).toBe(5);
    expect(first.assets.bitcoin.coingecko.highSinceJan1Usd).toBe(130.25);

    now += 1_000;
    await client.fetchSnapshot();
    expect(counter.count).toBe(5);

    now += 61_000;
    await client.fetchSnapshot();
    expect(counter.count).toBe(10);
    expect((client as unknown as { responseCache: Map<string, unknown> }).responseCache.size).toBe(5);
  });

  it("times out stalled provider reads", async () => {
    const fetcher = (async (_input: RequestInfo | URL, init?: RequestInit) => {
      return await new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () => reject(new DOMException("aborted", "AbortError")));
      });
    }) as typeof fetch;
    const client = new CoinGeckoReferenceClient({ fetcher, timeoutMs: 5 });
    await expect(client.fetchSnapshot()).rejects.toMatchObject({ name: "AbortError" });
  });

  it("sends an optional demo key only to CoinGecko", async () => {
    process.env.COINGECKO_DEMO_API_KEY = "test-demo-key";
    const counter = { count: 0 };
    const seenRequests: Array<{ url: string; headers: Record<string, string> }> = [];
    const baseFetcher = fixtureFetcher(counter);
    const fetcher = (async (input: RequestInfo | URL, init?: RequestInit) => {
      seenRequests.push({ url: String(input), headers: (init?.headers ?? {}) as Record<string, string> });
      return baseFetcher(input, init);
    }) as typeof fetch;
    try {
      const client = new CoinGeckoReferenceClient({ fetcher, now: () => Date.parse("2026-12-14T08:00:00.000Z") });
      await client.fetchSnapshot();
    } finally {
      delete process.env.COINGECKO_DEMO_API_KEY;
    }
    expect(seenRequests.filter((request) => request.url.includes("coingecko"))).toHaveLength(3);
    expect(seenRequests.filter((request) => request.url.includes("coingecko")).every((request) => request.headers["x-cg-demo-api-key"] === "test-demo-key")).toBe(true);
    expect(seenRequests.filter((request) => request.url.includes("geckoterminal")).every((request) => !("x-cg-demo-api-key" in request.headers))).toBe(true);
  });

  it("ignores blank endpoint and divergence settings", async () => {
    const keys = ["COINGECKO_API_BASE", "GECKOTERMINAL_API_BASE", "COINGECKO_REFERENCE_DIVERGENCE_PCT"];
    const previous = new Map(keys.map((key) => [key, process.env[key]]));
    const counter = { count: 0 };
    const seenUrls: string[] = [];
    const baseFetcher = fixtureFetcher(counter);
    const fetcher = (async (input: RequestInfo | URL, init?: RequestInit) => {
      seenUrls.push(String(input));
      return baseFetcher(input, init);
    }) as typeof fetch;
    try {
      for (const key of keys) process.env[key] = "";
      const client = new CoinGeckoReferenceClient({ fetcher, now: () => Date.parse("2026-12-14T08:00:00.000Z") });
      await client.fetchSnapshot();
      expect(configuredDivergenceThresholdPct()).toBe(1);
    } finally {
      for (const key of keys) {
        const value = previous.get(key);
        if (value === undefined) delete process.env[key];
        else process.env[key] = value;
      }
    }
    expect(seenUrls.filter((url) => url.includes("/coins/")).every((url) => url.startsWith(COINGECKO_API_BASE))).toBe(true);
    expect(seenUrls.filter((url) => url.includes("/networks/solana/")).every((url) => url.startsWith(GECKOTERMINAL_API_BASE))).toBe(true);
  });

  it("backs off after HTTP 429 and falls back to the checked-in snapshot", async () => {
    const counter = { count: 0 };
    const fetcher = (async () => {
      counter.count += 1;
      return jsonResponse({ error: "rate limited" }, 429);
    }) as typeof fetch;
    const client = new CoinGeckoReferenceClient({ fetcher, now: () => Date.parse("2026-12-14T08:00:00.000Z") });

    await expect(client.fetchSnapshot()).rejects.toMatchObject({ status: 429 });
    await expect(client.fetchSnapshot()).rejects.toMatchObject({ status: 429 });
    expect(counter.count).toBe(1);

    const fallback = await getCoinGeckoReferenceSnapshot(client);
    expect(fallback.sourceStatus).toBe("fallback-snapshot");
    expect(fallback.snapshot).toEqual(fallbackCoinGeckoReferenceSnapshot());
  });
});

describe("price-threshold reference math", () => {
  it("extracts plain, comma-separated and k-suffix thresholds", () => {
    expect(extractThresholdUsd("Bitcoin price > $99,999.99 by Dec 31, 2026")).toBe(99999.99);
    expect(extractThresholdUsd("Bitcoin hit $100k by December 31, 2026")).toBe(100000);
    expect(extractThresholdUsd("Ethereum reaches $4,000 by December 31, 2026")).toBe(4000);
  });

  it("computes spot/DEX divergence percentages and flags", () => {
    expect(divergencePercent(100, 102)).toBeCloseTo(2);
    expect(hasDivergence(100, 102, 1)).toBe(true);
    expect(hasDivergence(100, 100.5, 1)).toBe(false);
  });

  it("builds references only for the five BTC/ETH threshold pairs", () => {
    expect(Object.keys(PRICE_THRESHOLD_PAIR_ASSETS)).toHaveLength(5);
    const entries = registryEntriesFromSnapshot();
    for (const [pairId, assetId] of Object.entries(PRICE_THRESHOLD_PAIR_ASSETS)) {
      const pair = entries.find((item) => item.id === pairId);
      expect(pair, pairId).toBeDefined();
      const pairReference = buildCoinGeckoReference({
        entry: pair!,
        snapshot: fallbackCoinGeckoReferenceSnapshot(),
        sourceStatus: "fallback-snapshot"
      });
      expect(pairReference?.assetId).toBe(assetId);
      expect(pairReference?.thresholds.kalshi.thresholdUsd).not.toBeNull();
      expect(pairReference?.thresholds.polymarket.thresholdUsd).not.toBeNull();
    }
    const entry = entries.find((item) => item.id === "liq_btc_100k_2026");
    expect(entry).toBeDefined();
    const reference = buildCoinGeckoReference({
      entry: entry!,
      snapshot: fallbackCoinGeckoReferenceSnapshot(),
      sourceStatus: "fallback-snapshot",
      divergenceThresholdPct: 1
    });
    expect(reference?.assetId).toBe("bitcoin");
    expect(reference?.thresholds.kalshi.thresholdUsd).toBe(99999.99);
    expect(reference?.thresholds.polymarket.thresholdUsd).toBe(100000);
    expect(reference?.thresholds.kalshi.distanceUsd).toBeCloseTo(52756.99);
    expect(reference?.divergencePct).toBeCloseTo(0.03273, 4);
    expect(reference?.resolutionSourcesDiffer).toBe(true);
    expect(reference?.resolutionSourceNote).toContain("CF Benchmarks BRTI");

    const election = entries.find((item) => item.id === "liq_election_2028_vance");
    expect(buildCoinGeckoReference({ entry: election!, snapshot: fallbackCoinGeckoReferenceSnapshot(), sourceStatus: "live" })).toBeNull();
  });


  it("marks attested snapshots as current or latest fallback", () => {
    const entry = registryEntriesFromSnapshot().find((item) => item.id === "liq_btc_100k_2026")!;
    const snapshot = fallbackCoinGeckoReferenceSnapshot();
    const exactAttestation = {
      signature: "exact-signature",
      explorerUrl: "https://explorer.solana.com/tx/exact-signature?cluster=devnet",
      attestedAt: "2026-12-14T08:00:00.000Z",
      kind: "coingecko-reference" as const,
      referenceSnapshot: snapshot
    };
    const current = buildCoinGeckoReference({ entry, snapshot, sourceStatus: "live", attestation: exactAttestation });
    expect(current?.attestationSnapshotStatus).toBe("current");

    const latestAttestation = {
      ...exactAttestation,
      referenceSnapshot: { ...snapshot, generatedAt: "2026-12-14T07:00:00.000Z" }
    };
    const latest = buildCoinGeckoReference({ entry, snapshot, sourceStatus: "live", attestation: latestAttestation });
    expect(latest?.attestationSnapshotStatus).toBe("latest");
  });

  it("selects the exact persisted-snapshot attestation before falling back to the latest reference attestation", () => {
    const snapshot = fallbackCoinGeckoReferenceSnapshot();
    const exactHash = coinGeckoReferenceSnapshotHash(snapshot);
    const older = {
      signature: "older-signature",
      explorerUrl: "https://explorer.solana.com/tx/older-signature?cluster=devnet",
      attestedAt: "2026-12-14T08:00:00.000Z",
      kind: "coingecko-reference" as const,
      referenceSnapshot: { ...snapshot, generatedAt: "2026-12-14T07:00:00.000Z" }
    };
    const exact = {
      signature: "exact-signature",
      explorerUrl: "https://explorer.solana.com/tx/exact-signature?cluster=devnet",
      attestedAt: "2026-12-14T07:30:00.000Z",
      kind: "coingecko-reference" as const,
      referenceSnapshot: snapshot
    };
    expect(selectCoinGeckoReferenceAttestation({ [exactHash]: exact, stale: older }, snapshot)?.signature).toBe("exact-signature");
    expect(selectCoinGeckoReferenceAttestation({ stale: older }, { ...snapshot, generatedAt: "2026-12-14T09:00:00.000Z" })?.signature).toBe("older-signature");
  });

  it("hashes the canonical snapshot deterministically", () => {
    const snapshot = fallbackCoinGeckoReferenceSnapshot();
    const reordered = {
      assets: snapshot.assets,
      generatedAt: snapshot.generatedAt
    };
    expect(coinGeckoReferenceSnapshotHash(snapshot)).toBe(coinGeckoReferenceSnapshotHash(reordered));
    expect(coinGeckoReferenceSnapshotHash(snapshot)).toMatch(/^[a-f0-9]{64}$/);
  });
});
