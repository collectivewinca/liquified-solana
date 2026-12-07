# AGENTS.md

Rules for coding agents working in this repo:

- Work on a branch and open a PR. Never push to `main`.
- No secrets in commits: no API keys, wallet keypairs, seed phrases or tokens. Use env var names and `.env.example` placeholders only. Keypair files stay out of git (see `.gitignore`).
- Solana **devnet only**. No mainnet, no funded wallets, no spending, no order placement.
- Read-only against Jupiter, Kalshi and Polymarket data.
- Don't submit to the hackathon, register, or contact organizers.
- Keep README.md, CHANGELOG.md and AGENTS.md current with each PR.
