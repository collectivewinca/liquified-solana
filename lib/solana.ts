import {
  Connection,
  Keypair,
  LAMPORTS_PER_SOL,
  PublicKey,
  Transaction,
  TransactionInstruction,
  sendAndConfirmTransaction
} from "@solana/web3.js";
import bs58 from "bs58";
import { readFile, writeFile, mkdir } from "fs/promises";
import path from "path";
import { evidenceHash } from "./hash";
import { readAttestations, stateDir, writeAttestations } from "./state";
import type { AttestationInfo, GuardVerdict } from "./types";

export const MEMO_PROGRAM_ID = new PublicKey("MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr");
const DEFAULT_RPC = "https://api.devnet.solana.com";
const DEVNET_GENESIS_HASH = "EtWTRABZaYq6iMfeYKouRu166VU2xqa1wcaWoxPkrZBG";
const MEMO_PREFIX = "liquified-guard:v1:";

export function solanaConnection(): Connection {
  return new Connection(process.env.SOLANA_RPC_URL || DEFAULT_RPC, "confirmed");
}

export function defaultKeypairPath(): string {
  return path.join(stateDir(), "solana-keypair.json");
}

export async function loadOrCreateSigner(): Promise<Keypair> {
  const keypairPath = process.env.SOLANA_KEYPAIR_PATH || defaultKeypairPath();
  try {
    const raw = await readFile(/* turbopackIgnore: true */ keypairPath, "utf8");
    return Keypair.fromSecretKey(Uint8Array.from(JSON.parse(raw) as number[]));
  } catch (error) {
    if (process.env.SOLANA_KEYPAIR_PATH) {
      throw new Error(`Could not read SOLANA_KEYPAIR_PATH: ${error instanceof Error ? error.message : String(error)}`);
    }
    const keypair = Keypair.generate();
    await mkdir(path.dirname(keypairPath), { recursive: true });
    await writeFile(keypairPath, JSON.stringify([...keypair.secretKey]), { encoding: "utf8", mode: 0o600 });
    return keypair;
  }
}

export function memoTextForHash(hash: string): string {
  return `${MEMO_PREFIX}${hash}`;
}

function memoInstruction(hash: string, signer: PublicKey): TransactionInstruction {
  return new TransactionInstruction({
    keys: [{ pubkey: signer, isSigner: true, isWritable: false }],
    programId: MEMO_PROGRAM_ID,
    data: Buffer.from(memoTextForHash(hash), "utf8")
  });
}

export function explorerTxUrl(signature: string): string {
  return `https://explorer.solana.com/tx/${signature}?cluster=devnet`;
}

async function assertDevnetConnection(connection: Connection) {
  const genesisHash = await connection.getGenesisHash();
  if (genesisHash !== DEVNET_GENESIS_HASH) {
    throw new Error("SOLANA_RPC_URL is not a Solana devnet RPC; attestation refused");
  }
}

async function ensureDevnetBalance(connection: Connection, signer: Keypair, requiredCount: number) {
  if (!requiredCount) return;
  const balance = await connection.getBalance(signer.publicKey, "confirmed");
  const rentMinimum = await connection.getMinimumBalanceForRentExemption(0);
  const needed = rentMinimum + 10_000 * requiredCount;
  if (balance >= needed) return;
  try {
    const signature = await connection.requestAirdrop(signer.publicKey, LAMPORTS_PER_SOL);
    await connection.confirmTransaction(signature, "confirmed");
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (message.includes("410") || message.includes("faucet is closed")) {
      throw new Error(
        `The public devnet RPC faucet is closed. Fund ${signer.publicKey.toBase58()} with devnet SOL from a public devnet faucet, then rerun npm run attest.`
      );
    }
    throw error;
  }
}

export async function attestVerdicts(verdicts: GuardVerdict[]): Promise<{ total: number; skipped: number; attested: number; results: AttestationInfo[] }> {
  const existing = await readAttestations();
  const missing = verdicts.filter((verdict) => !existing[verdict.evidenceHash]);
  const results: AttestationInfo[] = [];
  if (!missing.length) {
    return { total: verdicts.length, skipped: verdicts.length, attested: 0, results };
  }

  const connection = solanaConnection();
  await assertDevnetConnection(connection);
  const signer = await loadOrCreateSigner();
  await ensureDevnetBalance(connection, signer, missing.length);

  for (const verdict of missing) {
    const transaction = new Transaction().add(memoInstruction(verdict.evidenceHash, signer.publicKey));
    const signature = await sendAndConfirmTransaction(connection, transaction, [signer], { commitment: "confirmed" });
    const info: AttestationInfo = {
      signature,
      explorerUrl: explorerTxUrl(signature),
      attestedAt: new Date().toISOString(),
      evidence: verdict.evidence
    };
    existing[verdict.evidenceHash] = info;
    results.push(info);
    await writeAttestations(existing);
  }
  return { total: verdicts.length, skipped: verdicts.length - missing.length, attested: missing.length, results };
}

function instructionDataBytes(data: unknown): Buffer | null {
  if (!data) return null;
  if (typeof data === "string") {
    // web3.js represents compiled instruction data as base58 in some RPC paths.
    try {
      return Buffer.from(bs58.decode(data));
    } catch {
      return Buffer.from(data, "utf8");
    }
  }
  if (data instanceof Uint8Array) return Buffer.from(data);
  if (Array.isArray(data)) return Buffer.from(data);
  return null;
}

export async function readMemoHashes(signature: string): Promise<string[]> {
  const connection = solanaConnection();
  const tx = await connection.getTransaction(signature, { commitment: "confirmed", maxSupportedTransactionVersion: 0 });
  if (!tx || tx.meta?.err) return [];
  const message = tx.transaction.message as unknown as Record<string, unknown>;
  const staticKeys = (message.staticAccountKeys ?? message.accountKeys ?? []) as PublicKey[];
  const instructions = (message.compiledInstructions ?? message.instructions ?? []) as Array<Record<string, unknown>>;
  const hashes: string[] = [];
  for (const instruction of instructions) {
    let programId: PublicKey | undefined;
    if (typeof instruction.programIdIndex === "number") programId = staticKeys[instruction.programIdIndex];
    if (instruction.programId instanceof PublicKey) programId = instruction.programId;
    if (!programId?.equals(MEMO_PROGRAM_ID)) continue;
    const bytes = instructionDataBytes(instruction.data);
    if (!bytes) continue;
    const text = bytes.toString("utf8");
    if (text.startsWith(MEMO_PREFIX)) hashes.push(text.slice(MEMO_PREFIX.length));
  }
  return hashes;
}

export async function verifySignature(signature: string, verdicts: GuardVerdict[]) {
  const memoHashes = await readMemoHashes(signature);
  const recomputed = verdicts.map((verdict) => ({
    verdictId: verdict.id,
    evidenceHash: verdict.evidenceHash,
    recomputedHash: evidenceHash(verdict.evidence),
    verdict: verdict.verdict,
    source: "current"
  }));
  const attestations = await readAttestations();
  const historical = Object.values(attestations)
    .filter((item) => item.signature === signature && item.evidence)
    .map((item) => ({
      verdictId: item.evidence!.pairId,
      evidenceHash: item.evidence ? evidenceHash(item.evidence) : "",
      recomputedHash: item.evidence ? evidenceHash(item.evidence) : "",
      verdict: item.evidence!.verdict,
      source: "stored-attestation"
    }));
  const candidates = [...recomputed, ...historical].filter((item, index, all) =>
    all.findIndex((other) => other.verdictId === item.verdictId && other.recomputedHash === item.recomputedHash) === index
  );
  const matches = candidates.filter((item) => memoHashes.includes(item.recomputedHash));
  return {
    signature,
    explorerUrl: explorerTxUrl(signature),
    memoHashes,
    status: matches.length ? "match" : memoHashes.length ? "no-match" : "not-found",
    matches,
    checkedAt: new Date().toISOString()
  };
}
