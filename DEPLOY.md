# Deploying Liquified Guard on a Linux VM

These steps target a plain Linux VM (for example exe.dev) behind HTTPS termination. No paid service is required.

## 1. Install runtime prerequisites

Use Node.js 22 or newer and npm 10 or newer.

```bash
node -v
npm -v
```

## 2. Copy or clone the repository

```bash
git clone <repository-url> liquified-solana
cd liquified-solana
git checkout main
```

## 3. Configure optional environment

```bash
cp .env.example .env
```

Edit `.env` only if overrides are needed. Typical production settings:

```bash
PORT=8080
SOLANA_RPC_URL=https://api.devnet.solana.com
LIQUIFIED_STATE_DIR=/var/lib/liquified-guard
```

Do not put a keypair in the repository. Either omit `SOLANA_KEYPAIR_PATH` and let the app generate `.liquified-guard/solana-keypair.json` (or `$LIQUIFIED_STATE_DIR/solana-keypair.json`) at first attestation, or point `SOLANA_KEYPAIR_PATH` at a devnet-only keypair file stored outside the repo.

## 4. Install, test and build

```bash
npm ci
npm test
npm run build
```

## 5. Start on the chosen port

```bash
PORT=8080 npm start
```

`npm start` runs `npm run warm-cache` before binding the HTTP port, so the first accepted `/api/verdicts` request can use the disk cache instead of waiting for live Jupiter reads. The server also starts a non-blocking warm-up when it boots.

For a simple systemd unit:

```ini
[Unit]
Description=Liquified Guard
After=network.target

[Service]
WorkingDirectory=/opt/liquified-solana
Environment=PORT=8080
Environment=SOLANA_RPC_URL=https://api.devnet.solana.com
Environment=LIQUIFIED_STATE_DIR=/var/lib/liquified-guard
ExecStart=/usr/bin/npm start
Restart=always
RestartSec=5

[Install]
WantedBy=multi-user.target
```

Create the state directory and make it writable by the service user before enabling the unit:

```bash
sudo mkdir -p /var/lib/liquified-guard
sudo chown <service-user>:<service-user> /var/lib/liquified-guard
sudo systemctl daemon-reload
sudo systemctl enable --now liquified-guard
```

Terminate HTTPS with the VM's existing reverse proxy and forward to `127.0.0.1:8080` (or the chosen `PORT`).

## 6. Create devnet evidence

After the app is running:

```bash
cd /opt/liquified-solana
npm run attest
```

The command uses devnet only, generates the signer if needed, writes one Memo transaction per unattested verdict hash, and stores explorer links in the state directory. It first tries the standard devnet RPC airdrop when the signer is underfunded. Solana's public devnet RPC no longer serves airdrops; if the command reports that the faucet is closed, copy the devnet-only signer address from that error, fund it with a public devnet faucet, then rerun `npm run attest`. The dashboard and `/api/verdicts` then display the transaction links.

## Docker alternative

```bash
docker build -t liquified-guard .
docker run --rm -p 8080:8080 \
  -e PORT=8080 \
  -e SOLANA_RPC_URL=https://api.devnet.solana.com \
  -v liquified-guard-state:/app/.liquified-guard \
  liquified-guard
```

Run attestations inside the container or mount the same state volume into a one-off container. Never bake a keypair into an image.
