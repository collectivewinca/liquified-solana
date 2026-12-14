# Changelog

## Unreleased

- 2026-12-14: Labelled non-current reference attestations as the latest reference snapshot and formatted their snapshot time with an explicit UTC timezone, without changing verdict logic.
- 2026-12-14: Recaptured documentation screenshots so the reference panel shows the reference Memo link and verification evidence shows the matching reference Memo hash.
- 2026-12-14: Fixed CoinGecko reference attestation matching by persisting the served reference snapshot for the attestation script, falling back to the latest stored cg-ref attestation after live refreshes, making verification use stored state without live reference/verdict recomputation, adding the 14 Dec live-QA report and real documentation screenshots, and improving mobile verdict cards/hash wrapping plus fallback copy.
- 2026-12-14: Added the separate CoinGecko Reference Check for the five BTC/ETH price-threshold pairs: server-side CoinGecko and GeckoTerminal adapters, 60-second-minimum cache, 429 backoff, checked-in fallback snapshot, threshold-distance and divergence display, additive `coinGeckoReference` API field, fixture-backed tests, and devnet Memo attestation/verification for the reference snapshot under `liquified-guard:cg-ref:v1:`.

- 2026-12-07: Added the deployed demo URL and noted that all verdicts are attested on devnet.
- 2026-12-07: Addressed product-owner review: added the synthetic ROUTE fixture, fixed candle-interval threshold parsing and resolver extraction, severity-ranked reasons, labelled refused spreads as not comparable, documented ownership/licensing/demo verification, aligned production startup, and added verdict-cache warm-up.
- 2026-12-07: Built the Liquified Guard MVP: Next.js dashboard and verdict API, Jupiter adapter, canonical registry fallback, Jupiter ID mapping, deterministic rule comparison, spread/liquidity scoring, fixture-backed tests, devnet Memo attestation CLI, verification view, Linux deployment guide and Dockerfile.
- 2026-12-07: Preserved evidence hashes across refreshes when verdict content is unchanged and reduced the devnet balance preflight to actual Memo transaction fee scale.
- 2026-12-07: Repository created for the Solana Perps & Prediction Markets hackathon.
