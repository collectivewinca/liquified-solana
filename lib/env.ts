import { readFile } from "fs/promises";
import path from "path";

export async function loadEnvFiles(options: { cwd?: string; nodeEnv?: string | undefined } = {}) {
  const cwd = options.cwd ?? process.cwd();
  const nodeEnv = options.nodeEnv ?? process.env.NODE_ENV;
  const files = [
    nodeEnv ? `.env.${nodeEnv}.local` : null,
    nodeEnv === "test" ? null : ".env.local",
    nodeEnv ? `.env.${nodeEnv}` : null,
    ".env"
  ].filter((file): file is string => Boolean(file));
  for (const file of files) await loadEnvFile(path.join(cwd, file));
}

export async function loadEnvFile(filePath = path.join(process.cwd(), ".env")) {
  let text: string;
  try {
    text = await readFile(filePath, "utf8");
  } catch {
    return;
  }
  for (const line of text.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const match = trimmed.match(/^([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/);
    if (!match) continue;
    const [, key, rawValue] = match;
    if (process.env[key] !== undefined) continue;
    const value = rawValue.replace(/^(['"])(.*)\1$/, "$2");
    process.env[key] = value;
  }
}
