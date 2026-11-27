import type { ConfirmedSignatureInfo, Connection, PublicKey } from "@solana/web3.js";
import { parseMemo, type Receipt } from "./x402";

export interface HistoryEntry {
  receipt: Receipt;
  inputPreview: string;
  resultPreview: string;
  createdAt: number;
}

export interface ChainCall {
  signature: string;
  serviceId: string;
  nonce: string;
  slot: number;
  blockTime: number | null;
  ok: boolean;
}

const key = (wallet: string) => `solpay.history.${wallet}`;

export function loadHistory(wallet: string): HistoryEntry[] {
  try {
    return JSON.parse(window.localStorage.getItem(key(wallet)) ?? "[]") as HistoryEntry[];
  } catch {
    return [];
  }
}

export function saveHistoryEntry(wallet: string, entry: HistoryEntry): HistoryEntry[] {
  const list = [entry, ...loadHistory(wallet).filter((e) => e.receipt.signature !== entry.receipt.signature)].slice(0, 200);
  window.localStorage.setItem(key(wallet), JSON.stringify(list));
  return list;
}

export function chainCallsFromSignatures(sigs: ConfirmedSignatureInfo[]): ChainCall[] {
  const out: ChainCall[] = [];
  for (const s of sigs) {
    const memo = parseMemo(s.memo);
    if (!memo) continue;
    out.push({ signature: s.signature, serviceId: memo.serviceId, nonce: memo.nonce, slot: s.slot, blockTime: s.blockTime ?? null, ok: !s.err });
  }
  return out;
}

/** Rebuilds SolPay call history purely from chain data: the memo on every payment identifies the call. */
export async function fetchChainCalls(connection: Connection, address: PublicKey, limit = 100): Promise<ChainCall[]> {
  const sigs = await connection.getSignaturesForAddress(address, { limit }, "confirmed");
  return chainCallsFromSignatures(sigs);
}
