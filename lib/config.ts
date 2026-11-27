import { PublicKey } from "@solana/web3.js";

export type Cluster = "devnet" | "localnet";

export const CLUSTER: Cluster =
  process.env.NEXT_PUBLIC_SOLANA_CLUSTER === "localnet" ? "localnet" : "devnet";

export const RPC_URL =
  process.env.NEXT_PUBLIC_SOLANA_RPC ||
  (CLUSTER === "localnet" ? "http://127.0.0.1:8899" : "https://api.devnet.solana.com");

export const MEMO_PROGRAM_ID = new PublicKey("MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr");

/** Circle's official USDC mint on Solana devnet (faucet: https://faucet.circle.com). */
export const DEVNET_USDC_MINT = "4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU";
export const USDC_DECIMALS = 6;

export const USDC_MINT = new PublicKey(process.env.NEXT_PUBLIC_USDC_MINT || DEVNET_USDC_MINT);

/**
 * Default treasury: a keyless program-derived address, so this repo never ships a private key.
 * Set NEXT_PUBLIC_SOLPAY_TREASURY to your own devnet wallet to actually receive the payments.
 */
export function defaultTreasury(): PublicKey {
  return PublicKey.findProgramAddressSync(
    [new TextEncoder().encode("solpay-treasury-v1")],
    MEMO_PROGRAM_ID,
  )[0];
}

export const TREASURY = process.env.NEXT_PUBLIC_SOLPAY_TREASURY
  ? new PublicKey(process.env.NEXT_PUBLIC_SOLPAY_TREASURY)
  : defaultTreasury();

/** Optional remote x402 gateway (see server/gateway-server.ts). Empty = in-browser gateway. */
export const GATEWAY_URL = process.env.NEXT_PUBLIC_GATEWAY_URL || "";

export function explorerTxUrl(signature: string, cluster: Cluster = CLUSTER, rpc: string = RPC_URL): string {
  const q = cluster === "localnet" ? `cluster=custom&customUrl=${encodeURIComponent(rpc)}` : "cluster=devnet";
  return `https://explorer.solana.com/tx/${signature}?${q}`;
}

export function explorerAddressUrl(address: string, cluster: Cluster = CLUSTER, rpc: string = RPC_URL): string {
  const q = cluster === "localnet" ? `cluster=custom&customUrl=${encodeURIComponent(rpc)}` : "cluster=devnet";
  return `https://explorer.solana.com/address/${address}?${q}`;
}
