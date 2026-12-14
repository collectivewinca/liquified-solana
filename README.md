# Liquified Guard (Solana)

**11 of 11 live pairs refused, and here is why.**

Verdicts attested on devnet; demo https://ve-liqsol.exe.xyz/

Liquified Guard checks whether a Kalshi event and a Polymarket event are really the same bet before anyone routes across them. It reads both venues through Jupiter's Solana Prediction API, compares deterministic rule features (threshold, close time, underlying, resolution source and side inversion), shows each venue's YES probability, cross-venue spread and visible depth, then returns **ROUTE** or **REFUSE** with exact reasons. Each verdict hash can be anchored in a Solana **devnet** Memo transaction.

Built during the Solana Perps & Prediction Markets hackathon (Dec 2026). Read-only: no orders, no funded mainnet wallet, no trading transaction construction, devnet evidence only.

## What is included

- Next.js App Router dashboard and public JSON API.
- Jupiter Prediction API adapter for event discovery, event details, market rules, prices and order books.
- Canonical registry sync from `https://liquified.ai/api/events` with `data/registry-snapshot.json` as fallback: 14 events served (11 registry pairs + 3 short-horizon windows); only the 11 registry pairs are evaluated.
- Jupiter mapping snapshot in `data/jupiter-mapping-snapshot.json`, generated from unauthenticated Jupiter event searches and validated at runtime. Kalshi contract tickers are resolved directly first, then through their parent event ticker when Jupiter groups multiple contracts under one event.
- Deterministic rule comparison with an optional OpenAI-compatible LLM second pass when `LLM_API_KEY` is configured. The app is fully functional without it.
- sha256 evidence hashes over canonical JSON and one devnet Memo transaction per attested verdict.
- Verification page and API that recompute stored hashes and compare them with Memo payloads.
- A clearly labelled synthetic ROUTE fixture at `/?fixture=route`; it never appears in `/api/verdicts` and uses fictional Testcoin market data only.
- Fixture-backed vitest coverage; tests do not use the network.

Unmapped or partially unavailable pairs are never dropped. They are shown as **REFUSE** with `NO_DATA` reasons. In particular, `liq_fed_cut_2026` is expected to remain unresolved/no-data because its Kalshi ticker does not currently resolve through Jupiter. `liq_btc_reserve_2027` is the flagship intentional mirage: creation of a formal reserve is not the same rule trigger as simply holding qualifying Bitcoin, so it must refuse.

## Quick start

```bash
npm install
npm test
npm run build
npm start
```

The server listens on `PORT` when set, otherwise port 3000:

```bash
PORT=8080 npm start
```

Open `/` for the dashboard, `/api/verdicts` for all verdicts, `/api/verdicts/<pair-id>` for one verdict, and `/verify` for transaction verification.

One-line verify command after attesting:

```bash
curl -s "http://localhost:3000/api/verify/<tx-signature>" | jq .status
```

## Devnet attestation

```bash
npm run attest
```

This recomputes current verdicts, creates `.liquified-guard/solana-keypair.json` if `SOLANA_KEYPAIR_PATH` is not set, and writes one Memo transaction per unattested verdict hash. It first tries the standard devnet RPC airdrop when the signer is underfunded; if the public RPC reports that its faucet is closed, fund the displayed devnet-only signer address with a public devnet faucet and rerun the command. The local attestation ledger prevents duplicate writes for the same hash. Explorer links are stored in `.liquified-guard/attestations.json` and shown in the dashboard and API.

The `.liquified-guard/` directory is git-ignored. Never commit keypairs, seed phrases or secrets.

## Environment

Copy `.env.example` if needed. All variables are optional for read-only operation:

| Name | Purpose |
| --- | --- |
| `PORT` | HTTP port for `npm start` |
| `JUPITER_API_BASE` | Override Jupiter Prediction API base URL |
| `SOLANA_RPC_URL` | Devnet RPC; defaults to `https://api.devnet.solana.com` |
| `SOLANA_KEYPAIR_PATH` | Existing devnet signer keypair JSON outside the repo |
| `LIQUIFIED_STATE_DIR` | Cache/keypair/attestation state directory; defaults to `.liquified-guard` |
| `LLM_API_KEY` | Enables the optional LLM rule-comparison pass |
| `LLM_BASE_URL` | OpenAI-compatible base URL |
| `LLM_MODEL` | OpenAI-compatible model name |

## Architecture

```text
canonical registry ─┐
                    ├─ mapping layer ── Jupiter reads ── venue snapshots
Jupiter IDs ────────┘                         │
                                              ├─ deterministic rule checks
                                              ├─ optional LLM reasons
                                              ├─ spread + liquidity score
                                              ▼
                                     verdict JSON + hash
                                              │
                                              ▼
                              Solana devnet Memo attestation
```

Important boundaries:

- Unauthenticated Jupiter reads were verified from the build machine in Portland, US.
- No Jupiter order endpoints are called.
- No mainnet RPC default or mainnet wallet is used.
- A REFUSED pair never gets a combined or blended price; venue prices remain side by side.
- Verdict generation is cached briefly in `.liquified-guard/verdict-cache.json` so the dashboard stays responsive despite Jupiter's unauthenticated rate limits.

## Existed before vs built during the hackathon

Existed before:

- The repository scaffold only: README, CHANGELOG, AGENTS and `.gitignore`.
- The external canonical registry endpoint and its event data.
- The public Jupiter Prediction API, Solana devnet and Solana Memo program.

Built during the hackathon:

- The complete Next.js dashboard, API, Jupiter adapter, registry fallback and mapping snapshot tooling.
- Deterministic venue-rule comparison, severity-ranked refusal reasons, spread and liquidity display, and synthetic ROUTE fixture.
- Canonical evidence hashing, devnet Memo attestation CLI, verification API/page, tests and deployment packaging.

## Development checks

```bash
npm test
npm run typecheck
npm run lint
npm run build
```

## Deployment

See [DEPLOY.md](./DEPLOY.md) for exact Linux VM steps. A Dockerfile is included for container-based deployment; deployment itself is intentionally out of scope for the hackathon workspace.
