import registrySnapshot from "@/data/registry-snapshot.json";
import type { RegistryEntry } from "./types";

export const REGISTRY_URL = "https://liquified.ai/api/events";

function validRegistryEntry(value: unknown): value is RegistryEntry {
  const entry = value as RegistryEntry;
  return Boolean(
    entry &&
      typeof entry.id === "string" &&
      typeof entry.title === "string" &&
      entry.kind === "registry" &&
      entry.kalshi &&
      entry.polymarket
  );
}

export function registryEntriesFromSnapshot(): RegistryEntry[] {
  return (registrySnapshot as unknown[]).filter(validRegistryEntry) as RegistryEntry[];
}

export async function loadRegistryEntries(fetcher: typeof fetch = fetch): Promise<{ entries: RegistryEntry[]; source: "live" | "snapshot" }> {
  try {
    const response = await fetcher(REGISTRY_URL, { cache: "no-store", headers: { accept: "application/json" } });
    if (!response.ok) throw new Error(`registry HTTP ${response.status}`);
    const body = (await response.json()) as unknown[];
    const entries = Array.isArray(body) ? (body.filter(validRegistryEntry) as RegistryEntry[]) : [];
    if (!entries.length) throw new Error("registry response had no registry entries");
    return { entries, source: "live" };
  } catch {
    return { entries: registryEntriesFromSnapshot(), source: "snapshot" };
  }
}
