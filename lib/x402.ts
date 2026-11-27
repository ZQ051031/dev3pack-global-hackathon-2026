import type { Cluster } from "./config";
import type { Asset, ServiceId } from "./services";

/**
 * x402-style payment protocol, adapted to Solana:
 *  1. Client calls a paid resource without payment  -> 402 + PaymentRequirements.
 *  2. Client pays on-chain (transfer + memo binding the payment to this exact request).
 *  3. Client retries with an `X-PAYMENT` header (base64 JSON PaymentPayload with the tx signature).
 *  4. Gateway verifies the transaction on-chain, then serves the result + `X-PAYMENT-RESPONSE` receipt.
 */
export const X402_VERSION = 1;
export const MEMO_PREFIX = "solpay:v1";
export const PAYMENT_HEADER = "X-PAYMENT";
export const PAYMENT_RESPONSE_HEADER = "X-PAYMENT-RESPONSE";

export interface PaymentRequirements {
  x402Version: number;
  scheme: "exact";
  network: `solana-${Cluster}`;
  resource: string;
  description: string;
  serviceId: ServiceId;
  asset: Asset;
  /** SPL mint for USDC payments, undefined for native SOL. */
  mint?: string;
  payTo: string;
  maxAmountRequired: string;
  inputHash: string;
  nonce: string;
  memo: string;
  expiresAt: number;
}

export interface PaymentPayload {
  x402Version: number;
  scheme: "exact";
  network: string;
  nonce: string;
  signature: string;
  payer: string;
}

export interface Receipt {
  serviceId: ServiceId;
  signature: string;
  payer: string;
  payTo: string;
  asset: Asset;
  amount: string;
  memo: string;
  slot: number;
  blockTime: number | null;
  network: string;
  explorerUrl: string;
}

export function encodeMemo(serviceId: ServiceId, inputHash: string, nonce: string): string {
  return `${MEMO_PREFIX}:${serviceId}:${inputHash}:${nonce}`;
}

export function parseMemo(memo: string | null | undefined): { serviceId: string; inputHash: string; nonce: string } | null {
  if (!memo) return null;
  const idx = memo.indexOf(MEMO_PREFIX + ":");
  if (idx < 0) return null;
  const parts = memo.slice(idx).trim().split(":");
  if (parts.length < 5) return null;
  const [, , serviceId, inputHash, nonce] = parts;
  if (!/^[a-z]+$/.test(serviceId) || !/^[0-9a-f]{16}$/.test(inputHash) || !/^[0-9a-f]{16}$/.test(nonce)) return null;
  return { serviceId, inputHash, nonce };
}

function toHex(bytes: Uint8Array): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

export async function hashInput(input: string): Promise<string> {
  const digest = await globalThis.crypto.subtle.digest("SHA-256", new TextEncoder().encode(input));
  return toHex(new Uint8Array(digest)).slice(0, 16);
}

export function randomNonce(): string {
  const b = new Uint8Array(8);
  globalThis.crypto.getRandomValues(b);
  return toHex(b);
}

function b64encode(s: string): string {
  const bytes = new TextEncoder().encode(s);
  let bin = "";
  bytes.forEach((b) => (bin += String.fromCharCode(b)));
  return btoa(bin);
}

function b64decode(s: string): string {
  const bin = atob(s);
  return new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)));
}

export function encodeHeader(value: unknown): string {
  return b64encode(JSON.stringify(value));
}

export function decodeHeader<T>(value: string): T {
  return JSON.parse(b64decode(value)) as T;
}
