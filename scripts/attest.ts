import { loadEnvFiles } from "../lib/env";
import { getVerdicts } from "../lib/guard";
import { attestVerdicts } from "../lib/solana";

await loadEnvFiles();
const result = await getVerdicts({ refresh: true });
const attestation = await attestVerdicts(result.verdicts);
console.log(
  JSON.stringify(
    {
      verdicts: attestation.total,
      alreadyAttested: attestation.skipped,
      newlyAttested: attestation.attested,
      transactions: attestation.results.map((item) => ({
        signature: item.signature,
        explorerUrl: item.explorerUrl
      }))
    },
    null,
    2
  )
);
