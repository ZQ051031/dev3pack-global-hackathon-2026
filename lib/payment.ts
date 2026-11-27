import { Buffer } from "buffer";
import {
  Connection,
  PublicKey,
  SystemProgram,
  Transaction,
  TransactionInstruction,
} from "@solana/web3.js";
import {
  createAssociatedTokenAccountIdempotentInstruction,
  createTransferCheckedInstruction,
  getAssociatedTokenAddressSync,
} from "@solana/spl-token";
import { MEMO_PROGRAM_ID, USDC_DECIMALS } from "./config";
import type { PaymentRequirements } from "./x402";

export function memoInstruction(memo: string, signer: PublicKey): TransactionInstruction {
  return new TransactionInstruction({
    programId: MEMO_PROGRAM_ID,
    keys: [{ pubkey: signer, isSigner: true, isWritable: false }],
    data: Buffer.from(memo, "utf8"),
  });
}

export interface BuiltPayment {
  transaction: Transaction;
  amount: bigint;
  /** Extra lamports added once so a brand-new treasury account becomes rent-exempt. */
  rentTopUp: bigint;
  lastValidBlockHeight: number;
}

/**
 * Builds the payment transaction for a 402 challenge: a SOL transfer or a USDC TransferChecked
 * to the treasury, plus an SPL Memo that binds the payment to service + input hash + nonce.
 */
export async function buildPaymentTransaction(
  connection: Connection,
  payer: PublicKey,
  req: PaymentRequirements,
): Promise<BuiltPayment> {
  const payTo = new PublicKey(req.payTo);
  let amount = BigInt(req.maxAmountRequired);
  let rentTopUp = 0n;
  const tx = new Transaction();

  if (req.asset === "SOL") {
    const [balance, rentMin] = await Promise.all([
      connection.getBalance(payTo, "confirmed"),
      connection.getMinimumBalanceForRentExemption(0, "confirmed"),
    ]);
    if (BigInt(balance) + amount < BigInt(rentMin)) {
      rentTopUp = BigInt(rentMin) - BigInt(balance) - amount;
      amount += rentTopUp;
    }
    tx.add(SystemProgram.transfer({ fromPubkey: payer, toPubkey: payTo, lamports: amount }));
  } else {
    if (!req.mint) throw new Error("USDC requirement is missing its mint");
    const mint = new PublicKey(req.mint);
    const source = getAssociatedTokenAddressSync(mint, payer, true);
    const destination = getAssociatedTokenAddressSync(mint, payTo, true);
    tx.add(createAssociatedTokenAccountIdempotentInstruction(payer, destination, payTo, mint));
    tx.add(createTransferCheckedInstruction(source, mint, destination, payer, amount, USDC_DECIMALS));
  }

  tx.add(memoInstruction(req.memo, payer));
  const { blockhash, lastValidBlockHeight } = await connection.getLatestBlockhash("confirmed");
  tx.recentBlockhash = blockhash;
  tx.feePayer = payer;
  return { transaction: tx, amount, rentTopUp, lastValidBlockHeight };
}

export async function getUsdcBalance(connection: Connection, owner: PublicKey, mint: PublicKey): Promise<number | null> {
  try {
    const ata = getAssociatedTokenAddressSync(mint, owner, true);
    const bal = await connection.getTokenAccountBalance(ata, "confirmed");
    return Number(bal.value.amount) / 10 ** USDC_DECIMALS;
  } catch {
    return null;
  }
}
