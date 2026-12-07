import { evidenceHash, sha256Hex } from "./hash";
import type { CanonicalEvidence, GuardVerdict, Venue, VenueSnapshot } from "./types";

const RULES = "Resolves Yes if fictional Testcoin reaches $100,000 by December 31, 2026 using the Fictional Reference Index.";
const TIMESTAMP = "2026-12-07T00:00:00.000Z";

function fixtureVenue(venue: Venue): VenueSnapshot {
  return {
    venue,
    registryRef: venue === "kalshi" ? "TESTCOIN-KALSHI" : "testcoin-polymarket-fixture",
    eventId: venue === "kalshi" ? "TESTCOIN-KALSHI" : "POLY-TESTCOIN-FIXTURE",
    marketId: venue === "kalshi" ? "TESTCOIN-KALSHI-100000.00" : "POLY-TESTCOIN-FIXTURE",
    eventTitle: "Will Testcoin reach $100,000 in 2026?",
    marketTitle: "Testcoin reaches $100,000",
    status: "fixture",
    closeTime: "2026-12-31T00:00:00.000Z",
    rules: RULES,
    registryFraming: "Testcoin reaches $100,000 by December 31, 2026",
    registryResolution: "Fictional Reference Index",
    sideInverted: false,
    prices: {
      yesProbability: venue === "kalshi" ? 0.52 : 0.53,
      noProbability: venue === "kalshi" ? 0.48 : 0.47,
      yesBid: venue === "kalshi" ? 0.51 : 0.52,
      yesAsk: venue === "kalshi" ? 0.53 : 0.54,
      noBid: venue === "kalshi" ? 0.47 : 0.46,
      noAsk: venue === "kalshi" ? 0.49 : 0.48
    },
    alignedYesProbability: venue === "kalshi" ? 0.52 : 0.53,
    orderbookDepthUsd: 250_000,
    unavailableReason: null
  };
}

export function syntheticRouteVerdict(): GuardVerdict {
  const evidence: CanonicalEvidence = {
    pairId: "fixture_route_synthetic",
    kalshiEventId: "TESTCOIN-KALSHI",
    polymarketEventId: "POLY-TESTCOIN-FIXTURE",
    kalshiRulesHash: sha256Hex(RULES),
    polymarketRulesHash: sha256Hex(RULES),
    verdict: "ROUTE",
    reasons: [],
    timestamp: TIMESTAMP
  };
  return {
    id: "fixture_route_synthetic",
    title: "Synthetic Testcoin ROUTE fixture",
    generatedAt: TIMESTAMP,
    verdict: "ROUTE",
    confidence: 0.97,
    dataStatus: "ok",
    reasons: [],
    venues: {
      kalshi: fixtureVenue("kalshi"),
      polymarket: fixtureVenue("polymarket")
    },
    spread: 0.01,
    liquidityScore: 92,
    evidenceHash: evidenceHash(evidence),
    evidence,
    attestation: null
  };
}
