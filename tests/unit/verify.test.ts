import { describe, expect, it } from "vitest";
import { Keypair, type ParsedTransactionWithMeta } from "@solana/web3.js";
import { verifyParsedPayment } from "../../lib/verify";
import { MEMO_PROGRAM_ID } from "../../lib/config";
import type { PaymentRequirements } from "../../lib/x402";

const payer = Keypair.generate().publicKey;
const treasury = Keypair.generate().publicKey;
const mint = Keypair.generate().publicKey;
const ata = Keypair.generate().publicKey;

const baseReq: PaymentRequirements = {
  x402Version: 1,
  scheme: "exact",
  network: "solana-devnet",
  resource: "x",
  description: "d",
  serviceId: "summarize",
  asset: "SOL",
  payTo: treasury.toBase58(),
  maxAmountRequired: "100000",
  inputHash: "0123456789abcdef",
  nonce: "fedcba9876543210",
  memo: "solpay:v1:summarize:0123456789abcdef:fedcba9876543210",
  expiresAt: Date.now() + 60_000,
};

function tx(opts: { memo?: string; delta?: number; err?: unknown; token?: { pre: string; post: string } }): ParsedTransactionWithMeta {
  const keys = [payer, treasury, ata, MEMO_PROGRAM_ID].map((pubkey, i) => ({ pubkey, signer: i === 0, writable: i < 3 }));
  return {
    slot: 42,
    blockTime: 1_800_000_000,
    transaction: {
      signatures: ["sig"],
      message: {
        accountKeys: keys,
        recentBlockhash: "x",
        instructions: [{ programId: MEMO_PROGRAM_ID, program: "spl-memo", parsed: opts.memo ?? baseReq.memo }],
      },
    },
    meta: {
      err: opts.err ?? null,
      fee: 5000,
      preBalances: [1_000_000_000, 5_000_000, 0, 1],
      postBalances: [1_000_000_000 - (opts.delta ?? 100_000) - 5000, 5_000_000 + (opts.delta ?? 100_000), 0, 1],
      preTokenBalances: opts.token
        ? [{ accountIndex: 2, mint: mint.toBase58(), owner: treasury.toBase58(), uiTokenAmount: { amount: opts.token.pre, decimals: 6, uiAmount: null } }]
        : [],
      postTokenBalances: opts.token
        ? [{ accountIndex: 2, mint: mint.toBase58(), owner: treasury.toBase58(), uiTokenAmount: { amount: opts.token.post, decimals: 6, uiAmount: null } }]
        : [],
      innerInstructions: [],
    },
  } as unknown as ParsedTransactionWithMeta;
}

describe("on-chain payment verification", () => {
  it("accepts an exact SOL payment with the right memo", () => {
    const r = verifyParsedPayment(tx({}), baseReq);
    expect(r).toMatchObject({ ok: true, amount: 100_000n, payer: payer.toBase58(), slot: 42 });
  });
  it("rejects missing, failed, underpaid and mismatched-memo transactions", () => {
    expect(verifyParsedPayment(null, baseReq).ok).toBe(false);
    expect(verifyParsedPayment(tx({ err: { InstructionError: [0, "x"] } }), baseReq).ok).toBe(false);
    expect(verifyParsedPayment(tx({ delta: 99_999 }), baseReq)).toMatchObject({ ok: false, reason: expect.stringMatching(/Underpaid/) });
    expect(verifyParsedPayment(tx({ memo: "solpay:v1:summarize:0123456789abcdef:0000000000000000" }), baseReq)).toMatchObject({
      ok: false,
      reason: expect.stringMatching(/memo/),
    });
  });
  it("verifies USDC by the treasury-owned token balance delta", () => {
    const req = { ...baseReq, asset: "USDC" as const, mint: mint.toBase58(), maxAmountRequired: "20000" };
    expect(verifyParsedPayment(tx({ delta: 0, token: { pre: "0", post: "20000" } }), req)).toMatchObject({ ok: true, amount: 20_000n });
    expect(verifyParsedPayment(tx({ delta: 0, token: { pre: "50000", post: "60000" } }), req).ok).toBe(false);
    expect(verifyParsedPayment(tx({ delta: 0 }), req).ok).toBe(false);
  });
});
