import { loadEnvFiles } from "../lib/env";
import { getVerdicts } from "../lib/guard";

await loadEnvFiles();
const result = await getVerdicts();
console.log(`warmed verdict cache: ${result.verdicts.length} verdicts generated at ${result.generatedAt}`);
