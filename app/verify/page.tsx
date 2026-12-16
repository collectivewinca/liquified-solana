import { verifySignature } from "@/lib/solana";
import { readReferenceSnapshot, readVerdictCache } from "@/lib/state";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

interface PageProps {
  searchParams: Promise<{ tx?: string }>;
}

export default async function VerifyPage({ searchParams }: PageProps) {
  const { tx } = await searchParams;
  let verification = null;
  let error: string | null = null;
  if (tx) {
    try {
      const [verdictCache, referenceSnapshot] = await Promise.all([readVerdictCache(), readReferenceSnapshot()]);
      verification = await verifySignature(tx, verdictCache?.verdicts ?? [], referenceSnapshot);
    } catch (caught) {
      error = caught instanceof Error ? caught.message : String(caught);
    }
  }

  return (
    <main>
      <section className="hero">
        <h1>Verify devnet evidence</h1>
        <p>Paste a Solana devnet Memo transaction signature. The app recomputes stored verdict hashes and compares them with the Memo payload.</p>
      </section>
      <section className="panel panel-pad">
        <form method="get">
          <input type="text" name="tx" defaultValue={tx ?? ""} placeholder="devnet transaction signature" />
          <button type="submit">Verify</button>
        </form>
      </section>
      {error ? <section className="panel panel-pad" style={{ marginTop: "1rem" }}><h2>Verification failed</h2><p>{error}</p></section> : null}
      {verification ? (
        <section className="panel panel-pad" style={{ marginTop: "1rem" }}>
          <h2>Result: {verification.status}</h2>
          <p><a href={verification.explorerUrl}>Open transaction in Solana Explorer</a></p>
          <h3>Verdict Memo hashes</h3>
          {verification.memoHashes.length ? (
            <ul>{verification.memoHashes.map((hash) => <li className="mono hash-text" key={hash}>{hash}</li>)}</ul>
          ) : (
            <p className="muted">No verdict Memo payload found.</p>
          )}
          <h3>CoinGecko reference Memo hashes</h3>
          {verification.referenceMemoHashes.length ? (
            <ul>{verification.referenceMemoHashes.map((hash) => <li className="mono hash-text" key={hash}>{hash}</li>)}</ul>
          ) : (
            <p className="muted">No CoinGecko reference Memo payload found.</p>
          )}
          <h3>Matches</h3>
          {verification.matches.length ? (
            <ul>
              {verification.matches.map((match) => (
                <li key={match.verdictId}>
                  {match.verdictId}: <span className="mono hash-text">{match.recomputedHash}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="muted">No stored verdict hash matches this transaction.</p>
          )}
          <h3>Reference snapshot matches</h3>
          {verification.referenceMatches.length ? (
            <ul>
              {verification.referenceMatches.map((match) => (
                <li key={match.recomputedHash}>
                  CoinGecko reference snapshot: <span className="mono hash-text">{match.recomputedHash}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="muted">No current or stored CoinGecko reference snapshot hash matches this transaction.</p>
          )}
        </section>
      ) : null}
    </main>
  );
}
