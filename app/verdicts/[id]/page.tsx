import Link from "next/link";
import { notFound } from "next/navigation";
import { getVerdict } from "@/lib/guard";
import { formatProbability, formatSpread, formatUsd, shortHash } from "@/lib/format";
import type { VenueSnapshot } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

interface PageProps {
  params: Promise<{ id: string }>;
}

function VenueCard({ venue }: { venue: VenueSnapshot }) {
  return (
    <section className="panel panel-pad">
      <h2>{venue.venue === "kalshi" ? "Kalshi" : "Polymarket"}</h2>
      <p className="muted small mono">{venue.eventId ?? "event unavailable"} / {venue.marketId ?? "market unavailable"}</p>
      <p><strong>{venue.eventTitle ?? "No event title"}</strong><br />{venue.marketTitle ?? "No market title"}</p>
      <div className="stats" style={{ gridTemplateColumns: "repeat(2, minmax(0, 1fr))" }}>
        <div className="stat"><span>YES probability</span><b>{formatProbability(venue.prices.yesProbability)}</b></div>
        <div className="stat"><span>NO probability</span><b>{formatProbability(venue.prices.noProbability)}</b></div>
        <div className="stat"><span>visible depth</span><b>{formatUsd(venue.orderbookDepthUsd)}</b></div>
        <div className="stat"><span>close</span><b className="small">{venue.closeTime ? new Date(venue.closeTime).toLocaleString() : "unknown"}</b></div>
      </div>
      <h3>Registry framing</h3>
      <p>{venue.registryFraming}</p>
      <h3>Registry resolution</h3>
      <p>{venue.registryResolution}</p>
      <h3>Venue rulebook</h3>
      <div className="rulebook">{venue.rules ?? venue.unavailableReason ?? "No venue rule text available."}</div>
    </section>
  );
}

export default async function VerdictDetailPage({ params }: PageProps) {
  const { id } = await params;
  const verdict = await getVerdict(id);
  if (!verdict) notFound();

  return (
    <main>
      <p><Link href="/">← all events</Link></p>
      <section className="hero">
        <h1>{verdict.title}</h1>
        <p>{verdict.id} · generated {new Date(verdict.generatedAt).toLocaleString()}</p>
      </section>

      <div className="stats">
        <div className="stat"><span>verdict</span><b className={verdict.verdict === "ROUTE" ? "" : ""}>{verdict.verdict}</b></div>
        <div className="stat"><span>confidence</span><b>{Math.round(verdict.confidence * 100)}%</b></div>
        <div className="stat"><span>spread</span><b className="small">{verdict.verdict === "REFUSE" ? "spread not comparable" : formatSpread(verdict.spread)}</b></div>
        <div className="stat"><span>liquidity score</span><b>{verdict.liquidityScore ?? 0}/100</b></div>
      </div>

      <section className="panel panel-pad" style={{ marginBottom: "1rem" }}>
        <h2>Decision reasons</h2>
        <ol className="reasons">
          {verdict.reasons.map((reason) => {
            const match = reason.match(/^(CRITICAL|HIGH|MEDIUM|LOW):\s*(.*)$/);
            const severity = (match?.[1] || "medium").toLowerCase();
            return (
              <li key={reason}>
                <span className={`severity severity-${severity}`}>{severity}</span> {match?.[2] ?? reason}
              </li>
            );
          })}
        </ol>
        <h3>Evidence hash</h3>
        <p className="mono">{verdict.evidenceHash}</p>
        {verdict.attestation ? (
          <p><a href={verdict.attestation.explorerUrl}>View Solana devnet Memo transaction</a> <span className="muted mono small">{shortHash(verdict.attestation.signature)}</span></p>
        ) : (
          <p className="muted">Not yet attested on devnet. Run <span className="mono">npm run attest</span>.</p>
        )}
      </section>

      <div className="grid-2">
        <VenueCard venue={verdict.venues.kalshi} />
        <VenueCard venue={verdict.venues.polymarket} />
      </div>
    </main>
  );
}
