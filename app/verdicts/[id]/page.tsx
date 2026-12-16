import Link from "next/link";
import { notFound } from "next/navigation";
import { getVerdict } from "@/lib/guard";
import { formatPercent, formatProbability, formatSpread, formatUsd, formatUsdPrecise, referenceSnapshotTimeLabel, shortHash } from "@/lib/format";
import type { CoinGeckoReference, VenueSnapshot } from "@/lib/types";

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

function distanceLabel(distanceUsd: number | null, distancePct: number | null): string {
  if (distanceUsd === null) return "no data";
  const direction = distanceUsd >= 0 ? "remaining to threshold" : "spot above threshold";
  return `${formatUsdPrecise(Math.abs(distanceUsd))} ${direction}${distancePct === null ? "" : ` (${formatPercent(Math.abs(distancePct))} of spot)`}`;
}

function CoinGeckoReferencePanel({ reference }: { reference: CoinGeckoReference }) {
  const attestedSnapshotAt = reference.attestation?.referenceSnapshot?.generatedAt;
  return (
    <section className="panel panel-pad reference-panel">
      <div className="fixture-heading">
        <div>
          <span className="badge badge-fixture">reference only — verdict unchanged</span>
          <h2>CoinGecko Reference Check</h2>
        </div>
        {reference.divergenceFlag ? <span className="badge badge-refuse">divergence flagged</span> : <span className="badge badge-route">within divergence limit</span>}
      </div>
      <p className="muted">
        Reference market data for the underlying asset only. It is not combined with either venue price and does not participate in the ROUTE/REFUSE decision.
      </p>
      {reference.sourceStatus === "fallback-snapshot" ? (
        <p className="muted small">Live reference data unavailable, showing cached snapshot.</p>
      ) : null}
      <div className="stats reference-stats">
        <div className="stat"><span>CoinGecko {reference.symbol} spot</span><b>{formatUsdPrecise(reference.spot.spotUsd)}</b></div>
        <div className="stat"><span>24h high</span><b>{formatUsdPrecise(reference.spot.high24hUsd)}</b></div>
        <div className="stat"><span>24h low</span><b>{formatUsdPrecise(reference.spot.low24hUsd)}</b></div>
        <div className="stat"><span>high since Jan 1</span><b>{formatUsdPrecise(reference.spot.highSinceJan1Usd)}</b></div>
        <div className="stat">
          <span>Solana DEX {reference.dex?.tokenSymbol ?? reference.symbol}</span>
          <b>{formatUsdPrecise(reference.dex?.priceUsd ?? null)}</b>
          {reference.dex?.poolName ? <span className="small">{reference.dex.poolName}{reference.dex.dexId ? ` · ${reference.dex.dexId}` : ""}</span> : null}
        </div>
      </div>
      <div className="grid-2">
        <div>
          <h3>Kalshi threshold</h3>
          <p><strong>{formatUsdPrecise(reference.thresholds.kalshi.thresholdUsd)}</strong></p>
          <p className="muted small">{distanceLabel(reference.thresholds.kalshi.distanceUsd, reference.thresholds.kalshi.distancePctOfSpot)}</p>
        </div>
        <div>
          <h3>Polymarket threshold</h3>
          <p><strong>{formatUsdPrecise(reference.thresholds.polymarket.thresholdUsd)}</strong></p>
          <p className="muted small">{distanceLabel(reference.thresholds.polymarket.distanceUsd, reference.thresholds.polymarket.distancePctOfSpot)}</p>
        </div>
      </div>
      <p>
        Spot vs Solana DEX divergence: <strong>{formatPercent(reference.divergencePct)}</strong>
        <span className="muted small"> (flag threshold {formatPercent(reference.divergenceThresholdPct)})</span>
      </p>
      {reference.resolutionSourceNote ? <p className="muted small">{reference.resolutionSourceNote}</p> : null}
      <p className="small muted">
        <a href={reference.attribution.coingecko.url}>{reference.attribution.coingecko.label}</a> · <a href={reference.attribution.geckoTerminal.url}>{reference.attribution.geckoTerminal.label}</a> · snapshot <span className="mono">{shortHash(reference.snapshotHash)}</span>
        {reference.attestation ? (
          <>
            {" "}· <a href={reference.attestation.explorerUrl}>devnet reference Memo</a>
            {attestedSnapshotAt ? (
              <span>
                {reference.attestationSnapshotStatus === "latest"
                  ? ` · ${referenceSnapshotTimeLabel("latest", attestedSnapshotAt)}`
                  : ` (${referenceSnapshotTimeLabel("current", attestedSnapshotAt)})`}
              </span>
            ) : null}
          </>
        ) : null}
      </p>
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
        <p className="mono hash-text">{verdict.evidenceHash}</p>
        {verdict.attestation ? (
          <p><a href={verdict.attestation.explorerUrl}>View Solana devnet Memo transaction</a> <span className="muted mono small">{shortHash(verdict.attestation.signature)}</span></p>
        ) : (
          <p className="muted">Not yet attested on devnet. Run <span className="mono">npm run attest</span>.</p>
        )}
      </section>

      {verdict.coinGeckoReference ? <CoinGeckoReferencePanel reference={verdict.coinGeckoReference} /> : null}

      <div className="grid-2">
        <VenueCard venue={verdict.venues.kalshi} />
        <VenueCard venue={verdict.venues.polymarket} />
      </div>
    </main>
  );
}
