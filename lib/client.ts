import type { Connection, PublicKey, Transaction } from "@solana/web3.js";
import { buildPaymentTransaction } from "./payment";
import type { ServiceCallBody } from "./gateway";
import type { Asset, ServiceId } from "./services";
import {
  encodeHeader,
  PAYMENT_HEADER,
  X402_VERSION,
  type PaymentPayload,
  type PaymentRequirements,
  type Receipt,
} from "./x402";

export type Fetcher = (req: Request) => Promise<Response>;
export type Step = "quote" | "sign" | "confirm" | "verify" | "done";

export interface PayingWallet {
  publicKey: PublicKey;
  sendTransaction(tx: Transaction, connection: Connection): Promise<string>;
}

export interface PaidCallResult {
  result: Record<string, unknown>;
  receipt: Receipt;
  requirements: PaymentRequirements;
  rentTopUp: string;
}

export class PaymentError extends Error {
  constructor(message: string, public status?: number, public signature?: string) {
    super(message);
  }
}

/** The x402 client loop: request → 402 → pay on Solana → retry with X-PAYMENT → result + receipt. */
export async function payAndCall(args: {
  fetcher: Fetcher;
  baseUrl: string;
  serviceId: ServiceId;
  body: Omit<ServiceCallBody, "asset">;
  asset: Asset;
  connection: Connection;
  wallet: PayingWallet;
  onStep?: (step: Step, info?: Record<string, unknown>) => void;
}): Promise<PaidCallResult> {
  const { fetcher, baseUrl, serviceId, asset, connection, wallet, onStep } = args;
  const url = `${baseUrl.replace(/\/$/, "")}/api/services/${serviceId}`;
  const payloadBody = JSON.stringify({ ...args.body, asset });
  const post = (headers: Record<string, string> = {}) =>
    fetcher(new Request(url, { method: "POST", headers: { "content-type": "application/json", ...headers }, body: payloadBody }));

  onStep?.("quote");
  const first = await post();
  const firstBody = (await first.json()) as { accepts?: PaymentRequirements[]; error?: string };
  if (first.status !== 402 || !firstBody.accepts?.length) {
    throw new PaymentError(firstBody.error ?? `Expected 402 Payment Required, got ${first.status}`, first.status);
  }
  const requirements = firstBody.accepts[0];

  onStep?.("sign", { requirements });
  const built = await buildPaymentTransaction(connection, wallet.publicKey, requirements);
  const signature = await wallet.sendTransaction(built.transaction, connection);

  onStep?.("confirm", { signature });
  const conf = await connection.confirmTransaction(
    { signature, blockhash: built.transaction.recentBlockhash!, lastValidBlockHeight: built.lastValidBlockHeight },
    "confirmed",
  );
  if (conf.value.err) throw new PaymentError(`Payment transaction failed: ${JSON.stringify(conf.value.err)}`, undefined, signature);

  onStep?.("verify", { signature });
  const payment: PaymentPayload = {
    x402Version: X402_VERSION,
    scheme: "exact",
    network: requirements.network,
    nonce: requirements.nonce,
    signature,
    payer: wallet.publicKey.toBase58(),
  };
  const second = await post({ [PAYMENT_HEADER]: encodeHeader(payment) });
  const secondBody = (await second.json()) as { result?: Record<string, unknown>; receipt?: Receipt; error?: string };
  if (second.status !== 200 || !secondBody.result || !secondBody.receipt) {
    throw new PaymentError(secondBody.error ?? `Gateway returned ${second.status}`, second.status, signature);
  }
  onStep?.("done", { receipt: secondBody.receipt });
  return { result: secondBody.result, receipt: secondBody.receipt, requirements, rentTopUp: built.rentTopUp.toString() };
}
