import Link from "next/link";
import { syntheticRouteVerdict } from "@/lib/fixture";
import { getVerdicts } from "@/lib/guard";
import { formatProbability, formatSpread, shortHash } from "@/lib/format";
import type { GuardVerdict } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function VerdictBadge({ verdict }: { verdict: GuardVerdict["verdict"] }) {
  return <span className={`badge ${verdict === "ROUTE" ? "badge-route" : "badge-refuse"}`}>{verdict}</span>;
}

export default async function DashboardPage({ searchParams }: { searchParams?: Promise<Record<string, string | string[] | undefined>> }) {
  const params = await searchParams;
  const showFixture = params?.fixture === "route";
  const fixture = showFixture ? syntheticRouteVerdict() : null;
  const result = await getVerdicts();
  const mapped = result.verdicts.filter((verdict) => verdict.venues.kalshi.eventId && verdict.venues.polymarket.eventId).length;
  const refused = result.verdicts.filter((verdict) => verdict.verdict === "REFUSE").length;
  const leadLine = `${refused} of ${result.verdicts.length} live pairs refused, and here is why.`;

  return (
    <main>
      <section className="hero">
        <h1>{leadLine}</h1>
        <p>
          Liquified Guard compares Kalshi and Polymarket rulebooks before routing, exposes the evidence as JSON, and anchors each verdict hash on Solana devnet.
        </p>
        <p className="small"><Link href="/?fixture=route">View the synthetic ROUTE fixture</Link></p>
      </section>

      <div className="stats">
        <div className="stat"><span>registry pairs</span><b>{result.verdicts.length}</b></div>
        <div className="stat"><span>mapped pairs</span><b>{mapped}</b></div>
        <div className="stat"><span>route verdicts</span><b>{result.verdicts.filter((v) => v.verdict === "ROUTE").length}</b></div>
        <div className="stat"><span>generated</span><b className="small">{new Date(result.generatedAt).toLocaleString()}</b></div>
      </div>

      {fixture ? (
        <section className="panel panel-pad fixture-panel">
          <div className="fixture-heading">
            <div>
              <span className="badge badge-fixture">synthetic example, not a live market</span>
              <h2>{fixture.title}</h2>
            </div>
            <VerdictBadge verdict={fixture.verdict} />
          </div>
          <p className="muted">
            This deterministic test fixture shows a ROUTE only because the resolution source, threshold, deadline and wording all match.
            It is never included in <span className="mono">/api/verdicts</span>.
          </p>
          <div className="stats fixture-stats">
            <div className="stat"><span>Kalshi YES</span><b>{formatProbability(fixture.venues.kalshi.alignedYesProbability)}</b></div>
            <div className="stat"><span>Polymarket YES</span><b>{formatProbability(fixture.venues.polymarket.alignedYesProbability)}</b></div>
            <div className="stat"><span>spread</span><b>{formatSpread(fixture.spread)}</b></div>
            <div className="stat"><span>liquidity score</span><b>{fixture.liquidityScore}/100</b></div>
          </div>
          <ul className="fixture-matches">
            <li>resolution source: Fictional Reference Index on both venues</li>
            <li>threshold: $100,000 on both venues</li>
            <li>deadline: December 31, 2026 on both venues</li>
            <li>wording: materially identical fictional rulebooks</li>
          </ul>
          <p className="mono small">evidence {shortHash(fixture.evidenceHash)}</p>
        </section>
      ) : null}

      <section className="panel verdict-table-panel">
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
                <td className="num">
                  {verdict.verdict === "REFUSE" ? <span className="muted small">spread not comparable</span> : formatSpread(verdict.spread)}
                </td>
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

      <section className="verdict-cards" aria-label="Verdict list">
        {result.verdicts.map((verdict) => (
          <article className="panel panel-pad verdict-card" key={verdict.id}>
            <div className="verdict-card-heading">
              <div>
                <Link href={`/verdicts/${verdict.id}`}><strong>{verdict.title}</strong></Link>
                <div className="muted small">{verdict.id} · {verdict.dataStatus}</div>
              </div>
              <VerdictBadge verdict={verdict.verdict} />
            </div>
            <div className="verdict-card-grid">
              <div><span>Kalshi YES</span><b>{formatProbability(verdict.venues.kalshi.alignedYesProbability)}</b></div>
              <div><span>Polymarket YES</span><b>{formatProbability(verdict.venues.polymarket.alignedYesProbability)}</b></div>
              <div><span>spread</span><b>{verdict.verdict === "REFUSE" ? "not comparable" : formatSpread(verdict.spread)}</b></div>
              <div><span>liquidity</span><b>{verdict.liquidityScore ?? 0}/100</b></div>
            </div>
            <p className="mono small">
              evidence <Link href={`/verdicts/${verdict.id}`}>{shortHash(verdict.evidenceHash)}</Link>
              {verdict.attestation ? <> · <a href={verdict.attestation.explorerUrl}>devnet tx</a></> : <span className="muted"> · not attested</span>}
            </p>
          </article>
        ))}
      </section>
    </main>
  );
}
