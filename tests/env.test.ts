import { mkdtemp, rm, writeFile } from "fs/promises";
import os from "os";
import path from "path";
import { afterEach, describe, expect, it } from "vitest";
import { loadEnvFiles } from "../lib/env";

const KEY = "LIQUIFIED_TEST_JUPITER_API_BASE";

afterEach(() => {
  delete process.env[KEY];
});

describe("environment file loading", () => {
  it("lets production overrides supply the CLI warm-up endpoint", async () => {
    const cwd = await mkdtemp(path.join(os.tmpdir(), "liquified-env-"));
    try {
      await writeFile(path.join(cwd, ".env"), `${KEY}=base\n`);
      await writeFile(path.join(cwd, ".env.production"), `${KEY}=production\n`);
      await loadEnvFiles({ cwd, nodeEnv: "production" });
      expect(process.env[KEY]).toBe("production");
    } finally {
      await rm(cwd, { recursive: true, force: true });
    }
  });
});
