import { mkdtemp, rm } from "fs/promises";
import { tmpdir } from "os";
import path from "path";
import { afterEach, describe, expect, it } from "vitest";
import { fallbackCoinGeckoReferenceSnapshot } from "../lib/coingecko";
import { referenceSnapshotForAttestation } from "../lib/reference-state";
import { readReferenceSnapshot, writeReferenceSnapshotIfChanged } from "../lib/state";

describe("reference snapshot state", () => {
  const previousStateDir = process.env.LIQUIFIED_STATE_DIR;

  afterEach(() => {
    if (previousStateDir === undefined) delete process.env.LIQUIFIED_STATE_DIR;
    else process.env.LIQUIFIED_STATE_DIR = previousStateDir;
  });

  it("reuses the persisted snapshot for attestation without fetching a fresh one", async () => {
    const dir = await mkdtemp(path.join(tmpdir(), "liquified-state-test-"));
    process.env.LIQUIFIED_STATE_DIR = dir;
    try {
      const snapshot = { ...fallbackCoinGeckoReferenceSnapshot(), generatedAt: "2026-12-14T08:30:00.000Z" };
      await writeReferenceSnapshotIfChanged(snapshot);
      const selected = await referenceSnapshotForAttestation();
      expect(selected.sourceStatus).toBe("persisted-snapshot");
      expect(selected.snapshot).toEqual(snapshot);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it("persists the served reference snapshot and does not rewrite an unchanged one", async () => {
    const dir = await mkdtemp(path.join(tmpdir(), "liquified-state-test-"));
    process.env.LIQUIFIED_STATE_DIR = dir;
    try {
      const snapshot = fallbackCoinGeckoReferenceSnapshot();
      expect(await writeReferenceSnapshotIfChanged(snapshot)).toBe(true);
      expect(await readReferenceSnapshot()).toEqual(snapshot);
      expect(await writeReferenceSnapshotIfChanged(snapshot)).toBe(false);
      const sameTimeNewPrice = JSON.parse(JSON.stringify(snapshot)) as typeof snapshot;
      sameTimeNewPrice.assets.bitcoin.coingecko.spotUsd = (sameTimeNewPrice.assets.bitcoin.coingecko.spotUsd ?? 0) + 1;
      expect(await writeReferenceSnapshotIfChanged(sameTimeNewPrice)).toBe(true);

      const refreshed = { ...snapshot, generatedAt: "2026-12-14T09:00:00.000Z" };
      expect(await writeReferenceSnapshotIfChanged(refreshed)).toBe(true);
      expect((await readReferenceSnapshot())?.generatedAt).toBe("2026-12-14T09:00:00.000Z");
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});
