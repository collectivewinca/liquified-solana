import { mkdir, readFile, writeFile } from "fs/promises";
import path from "path";
import type { AttestationInfo, GuardVerdict } from "./types";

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
  await writeFile(file, `${JSON.stringify(value, null, 2)}\n`, "utf8");
}

export async function readAttestations(): Promise<Record<string, AttestationInfo>> {
  return (await readJsonFile<Record<string, AttestationInfo>>(path.join(stateDir(), "attestations.json"))) ?? {};
}

export async function writeAttestations(attestations: Record<string, AttestationInfo>) {
  await writeJsonFile(path.join(stateDir(), "attestations.json"), attestations);
}

export async function readVerdictCache(): Promise<{ generatedAt: string; registrySource: string; verdicts: GuardVerdict[] } | null> {
  return readJsonFile(path.join(stateDir(), "verdict-cache.json"));
}

export async function writeVerdictCache(cache: { generatedAt: string; registrySource: string; verdicts: GuardVerdict[] }) {
  await writeJsonFile(path.join(stateDir(), "verdict-cache.json"), cache);
}
