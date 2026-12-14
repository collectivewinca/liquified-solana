import { describe, expect, it } from "vitest";
import { formatUtcMinute, referenceSnapshotTimeLabel } from "../lib/format";

describe("formatUtcMinute", () => {
  it("formats reference snapshot times with an explicit UTC timezone", () => {
    expect(formatUtcMinute("2026-12-14T18:05:31.000Z")).toBe("2026-12-14 18:05 UTC");
    expect(formatUtcMinute("2026-01-02T03:04:00.000Z")).toBe("2026-01-02 03:04 UTC");
  });

  it("labels a fallback attestation as the latest reference snapshot", () => {
    expect(referenceSnapshotTimeLabel("latest", "2026-12-14T18:05:31.000Z")).toBe("Showing latest reference snapshot: 2026-12-14 18:05 UTC");
    expect(referenceSnapshotTimeLabel("current", "2026-12-14T18:05:31.000Z")).toBe("snapshot 2026-12-14 18:05 UTC");
  });
});
