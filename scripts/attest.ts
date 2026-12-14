import { loadEnvFiles } from "../lib/env";
import { getVerdicts } from "../lib/guard";
import { attestCoinGeckoReferenceSnapshot, attestVerdicts } from "../lib/solana";
import { referenceSnapshotForAttestation } from "../lib/reference-state";

await loadEnvFiles();
const result = await getVerdicts({ refresh: true, persistReferenceSnapshot: false, includeCoinGeckoReference: false });
const reference = await referenceSnapshotForAttestation();
const attestation = await attestVerdicts(result.verdicts);
const referenceAttestation = await attestCoinGeckoReferenceSnapshot(reference.snapshot);
console.log(
  JSON.stringify(
    {
      verdicts: attestation.total,
      alreadyAttested: attestation.skipped,
      newlyAttested: attestation.attested,
      transactions: attestation.results.map((item) => ({
        signature: item.signature,
        explorerUrl: item.explorerUrl
      })),
      coinGeckoReference: {
        sourceStatus: reference.sourceStatus,
        snapshotHash: referenceAttestation.hash,
        alreadyAttested: referenceAttestation.skipped,
        transaction: referenceAttestation.result
          ? {
              signature: referenceAttestation.result.signature,
              explorerUrl: referenceAttestation.result.explorerUrl
            }
          : null
      }
    },
    null,
    2
  )
);
