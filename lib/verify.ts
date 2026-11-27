import type { Connection, ParsedTransactionWithMeta, PartiallyDecodedInstruction, ParsedInstruction } from "@solana/web3.js";
import { MEMO_PROGRAM_ID } from "./config";
import type { PaymentRequirements } from "./x402";

export type VerifyResult =
  | { ok: true; amount: bigint; payer: string; slot: number; blockTime: number | null }
  | { ok: false; reason: string };

type AnyIx = ParsedInstruction | PartiallyDecodedInstruction;

function memosOf(tx: ParsedTransactionWithMeta): string[] {
  const memoId = MEMO_PROGRAM_ID.toBase58();
  const all: AnyIx[] = [
    ...tx.transaction.message.instructions,
    ...(tx.meta?.innerInstructions ?? []).flatMap((i) => i.instructions),
  ];
  const out: string[] = [];
  for (const ix of all) {
    if (ix.programId.toBase58() !== memoId) continue;
    if ("parsed" in ix && typeof ix.parsed === "string") out.push(ix.parsed);
  }
  return out;
}

/** Pure check of a fetched transaction against the 402 requirements it claims to satisfy. */
export function verifyParsedPayment(tx: ParsedTransactionWithMeta | null, req: PaymentRequirements): VerifyResult {
  if (!tx) return { ok: false, reason: "Transaction not found on-chain (yet)" };
  if (!tx.meta) return { ok: false, reason: "Transaction has no status metadata" };
  if (tx.meta.err) return { ok: false, reason: `Transaction failed: ${JSON.stringify(tx.meta.err)}` };

  if (!memosOf(tx).includes(req.memo)) return { ok: false, reason: "Payment memo does not match this request" };

  const keys = tx.transaction.message.accountKeys.map((k) => k.pubkey.toBase58());
  const payer = keys[0];
  const required = BigInt(req.maxAmountRequired);
  let received = 0n;

  if (req.asset === "SOL") {
    const idx = keys.indexOf(req.payTo);
    if (idx < 0) return { ok: false, reason: "Treasury is not part of the transaction" };
    received = BigInt(tx.meta.postBalances[idx]) - BigInt(tx.meta.preBalances[idx]);
  } else {
    const match = (b: { owner?: string; mint: string }) => b.owner === req.payTo && b.mint === req.mint;
    const post = (tx.meta.postTokenBalances ?? []).filter(match);
    if (post.length === 0) return { ok: false, reason: "No USDC credited to the treasury" };
    for (const p of post) {
      const pre = (tx.meta.preTokenBalances ?? []).find((b) => b.accountIndex === p.accountIndex);
      received += BigInt(p.uiTokenAmount.amount) - BigInt(pre?.uiTokenAmount.amount ?? "0");
    }
  }

  if (received < required) return { ok: false, reason: `Underpaid: received ${received}, required ${required}` };
  return { ok: true, amount: received, payer, slot: tx.slot, blockTime: tx.blockTime ?? null };
}

export async function fetchAndVerifyPayment(
  connection: Connection,
  signature: string,
  req: PaymentRequirements,
  { attempts = 10, delayMs = 1500 } = {},
): Promise<VerifyResult> {
  let last: VerifyResult = { ok: false, reason: "Transaction not found on-chain (yet)" };
  for (let i = 0; i < attempts; i++) {
    const tx = await connection.getParsedTransaction(signature, {
      commitment: "confirmed",
      maxSupportedTransactionVersion: 0,
    });
    last = verifyParsedPayment(tx, req);
    if (last.ok || tx) return last;
    await new Promise((r) => setTimeout(r, delayMs));
  }
  return last;
}
