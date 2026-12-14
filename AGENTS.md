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
- Before finishing a change, run `npm test`, `npm run typecheck`, `npm run lint` and `npm run build` when the app or dependencies changed.
