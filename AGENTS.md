# AGENTS.md

Rules for coding agents working in this repo:

## Ownership

- Liquified owns the product and reviews.
- Alet merges.
- Never claim an arb on REFUSE.
- No outreach, no submissions.

## Working rules

- Work on a branch and open a PR. Never push to `main`.
- No secrets in commits: no API keys, wallet keypairs, seed phrases or tokens. Use env var names and `.env.example` placeholders only. Keypair files stay out of git (see `.gitignore`).
- Solana **devnet only**. No mainnet, no funded wallets, no spending, no order placement.
- Read-only against Jupiter, Kalshi and Polymarket data. Never call Jupiter order construction or execution endpoints.
- Don't submit to the hackathon, register, or contact organizers.
- Keep README.md, CHANGELOG.md and AGENTS.md current with each PR.
- Preserve the output wording rule: never surface a combined or blended price for a REFUSED pair in the UI, API or documentation.
- CoinGecko Reference Check is reference-only context for the five BTC/ETH price-threshold pairs. It must stay outside verdict evidence and must never change ROUTE/REFUSE or blend venue prices.
- CoinGecko and GeckoTerminal reads are server-side, keyless by default, cached for at least 60 seconds, backed off after HTTP 429, and covered by the checked-in fallback snapshot. Never commit API keys.
- CoinGecko reference snapshot Memos use only Solana devnet and the `liquified-guard:cg-ref:v1:` prefix.
- The served CoinGecko reference snapshot is persisted as `reference-snapshot.json` under `LIQUIFIED_STATE_DIR`; the attestation script must reuse that file when present instead of fetching a fresh snapshot.
- When the panel falls back to a non-current reference attestation, label it as the latest reference snapshot and show the snapshot time with an explicit UTC timezone.
- Verification must compare Memos with stored verdict/reference state and must not require live CoinGecko, GeckoTerminal or Jupiter recomputation.
- CLI scripts that import server-only modules must keep the `node --conditions=react-server --import tsx` launcher used in `package.json`.
- Before finishing a change, run `npm test`, `npm run typecheck`, `npm run lint` and `npm run build` when the app or dependencies changed.
