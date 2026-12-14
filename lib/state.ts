import { randomUUID } from "crypto";
import { mkdir, readFile, rename, rm, writeFile } from "fs/promises";
import path from "path";
import { canonicalJson } from "./hash";
import type { AttestationInfo, CoinGeckoReferenceSnapshot, GuardVerdict } from "./types";

export function stateDir(): string {
  return process.env.LIQUIFIED_STATE_DIR || path.join(process.cwd(), ".liquified-guard");
}

async function readJsonFile<T>(file: string): Promise<T | null> {
  try {
    return JSON.parse(await readFile(file, "utf8")) as T;
  } catch {
    return null;
  }
}

async function writeJsonFile(file: string, value: unknown) {
  await mkdir(path.dirname(file), { recursive: true });
  const tempFile = `${file}.${process.pid}.${randomUUID()}.tmp`;
  try {
    await writeFile(tempFile, `${JSON.stringify(value, null, 2)}\n`, "utf8");
    await rename(tempFile, file);
  } catch (error) {
    await rm(tempFile, { force: true }).catch(() => undefined);
    throw error;
  }
}

export async function readAttestations(): Promise<Record<string, AttestationInfo>> {
  return (await readJsonFile<Record<string, AttestationInfo>>(path.join(stateDir(), "attestations.json"))) ?? {};
}

export async function writeAttestations(attestations: Record<string, AttestationInfo>) {
  await writeJsonFile(path.join(stateDir(), "attestations.json"), attestations);
}

export async function readReferenceSnapshot(): Promise<CoinGeckoReferenceSnapshot | null> {
  return readJsonFile(path.join(stateDir(), "reference-snapshot.json"));
}

export async function writeReferenceSnapshot(snapshot: CoinGeckoReferenceSnapshot) {
  await writeJsonFile(path.join(stateDir(), "reference-snapshot.json"), snapshot);
}

export async function writeReferenceSnapshotIfChanged(snapshot: CoinGeckoReferenceSnapshot): Promise<boolean> {
  const existing = await readReferenceSnapshot();
  if (existing && canonicalJson(existing) === canonicalJson(snapshot)) return false;
  await writeReferenceSnapshot(snapshot);
  return true;
}

export interface VerdictCacheFile {
  generatedAt: string;
  registrySource: string;
  engineVersion?: string;
  verdicts: GuardVerdict[];
}

export async function readVerdictCache(): Promise<VerdictCacheFile | null> {
  return readJsonFile(path.join(stateDir(), "verdict-cache.json"));
}

export async function writeVerdictCache(cache: VerdictCacheFile) {
  await writeJsonFile(path.join(stateDir(), "verdict-cache.json"), cache);
}
