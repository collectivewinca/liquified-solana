import { describe, expect, it } from "vitest";
import { syntheticRouteVerdict } from "../lib/fixture";
import { compareVenueRules } from "../lib/rules";

describe("synthetic ROUTE fixture", () => {
  it("shows a deterministic ROUTE example without live-market data", () => {
    const fixture = syntheticRouteVerdict();
    expect(fixture.id).toBe("fixture_route_synthetic");
    expect(fixture.verdict).toBe("ROUTE");
    expect(fixture.reasons).toEqual([]);
    expect(fixture.evidenceHash).toBe(syntheticRouteVerdict().evidenceHash);
    expect(compareVenueRules(fixture.venues.kalshi, fixture.venues.polymarket).verdict).toBe("ROUTE");
    expect(fixture.venues.kalshi.eventId).toContain("TESTCOIN");
    expect(fixture.venues.polymarket.eventId).toContain("TESTCOIN");
  });
});
