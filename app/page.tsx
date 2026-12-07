import Link from "next/link";
import { getVerdicts } from "@/lib/guard";
import { formatProbability, formatSpread, shortHash } from "@/lib/format";
import type { GuardVerdict } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function VerdictBadge({ verdict }: { verdict: GuardVerdict["verdict"] }) {
  return <span className={`badge ${verdict === "ROUTE" ? "badge-route" : "badge-refuse"}`}>{verdict}</span>;
}

export default async function DashboardPage() {
  const result = await getVerdicts();
  const mapped = result.verdicts.filter((verdict) => verdict.venues.kalshi.eventId && verdict.venues.polymarket.eventId).length;

  return (
    <main>
      <section className="hero">
        <h1>Same bet, or only lookalike?</h1>
        <p>
          Liquified Guard compares Kalshi and Polymarket rulebooks before routing, exposes the evidence as JSON, and anchors each verdict hash on Solana devnet.
        </p>
      </section>

      <div className="stats">
        <div className="stat"><span>registry pairs</span><b>{result.verdicts.length}</b></div>
        <div className="stat"><span>mapped pairs</span><b>{mapped}</b></div>
        <div className="stat"><span>route verdicts</span><b>{result.verdicts.filter((v) => v.verdict === "ROUTE").length}</b></div>
        <div className="stat"><span>generated</span><b className="small">{new Date(result.generatedAt).toLocaleString()}</b></div>
      </div>

      <section className="panel">
        <table>
          <thead>
            <tr>
              <th>Event</th>
              <th>Kalshi YES</th>
              <th>Polymarket YES</th>
              <th>Spread</th>
              <th>Liquidity</th>
              <th>Verdict</th>
              <th>Evidence</th>
            </tr>
          </thead>
          <tbody>
            {result.verdicts.map((verdict) => (
              <tr key={verdict.id}>
                <td>
                  <Link href={`/verdicts/${verdict.id}`}><strong>{verdict.title}</strong></Link>
                  <div className="muted small">{verdict.id}</div>
                  <div className="muted small">{verdict.dataStatus}</div>
                </td>
                <td className="num">
                  {formatProbability(verdict.venues.kalshi.alignedYesProbability)}
                  <div className="muted small mono">{verdict.venues.kalshi.eventId ?? "unmapped"}</div>
                </td>
                <td className="num">
                  {formatProbability(verdict.venues.polymarket.alignedYesProbability)}
                  <div className="muted small mono">{verdict.venues.polymarket.eventId ?? "unmapped"}</div>
                  {verdict.venues.polymarket.sideInverted ? <div className="muted small">side inverted</div> : null}
                </td>
                <td className="num">{formatSpread(verdict.spread)}</td>
                <td className="num">{verdict.liquidityScore ?? 0}/100</td>
                <td><VerdictBadge verdict={verdict.verdict} /></td>
                <td className="mono small">
                  <Link href={`/verdicts/${verdict.id}`}>{shortHash(verdict.evidenceHash)}</Link>
                  {verdict.attestation ? (
                    <div><a href={verdict.attestation.explorerUrl}>devnet tx</a></div>
                  ) : (
                    <div className="muted">not attested</div>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </main>
  );
}
