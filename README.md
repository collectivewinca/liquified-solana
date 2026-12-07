# Liquified Guard (Solana)

Liquified Guard checks whether the same event on Kalshi and Polymarket is really the same bet before anyone routes or hedges across them. It reads both venues through Jupiter's Solana prediction API, compares the rules (threshold, deadline, price source), shows spread and depth, returns **ROUTE** or **REFUSE** with reasons, and writes each verdict hash to **Solana devnet** as settlement evidence.

Built during the Solana Perps & Prediction Markets hackathon (Dec 2026). Read-only: no orders, no funded wallets, devnet only.

Status: scaffold. See CHANGELOG.md and AGENTS.md.
