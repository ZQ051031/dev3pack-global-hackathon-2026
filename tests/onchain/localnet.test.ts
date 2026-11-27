/**
 * Real on-chain test against a local validator (`solana-test-validator`), same code path as devnet.
 * Run: solana-test-validator --reset  (in another shell), then `npm run test:onchain`.
 * Set SOLPAY_TEST_RPC to point at another cluster with an airdrop faucet.
 */
import { beforeAll, describe, expect, it } from "vitest";
import { Connection, Keypair, LAMPORTS_PER_SOL, PublicKey, type Transaction } from "@solana/web3.js";
import { createMint, getOrCreateAssociatedTokenAccount, mintTo } from "@solana/spl-token";
import { SolPayGateway } from "../../lib/gateway";
import { payAndCall, type PayingWallet } from "../../lib/client";
import { defaultTreasury } from "../../lib/config";
import { parseMemo } from "../../lib/x402";

const RPC = process.env.SOLPAY_TEST_RPC ?? "http://127.0.0.1:8899";
const connection = new Connection(RPC, "confirmed");
const user = Keypair.generate();
const treasury = defaultTreasury();
let usdcMint: PublicKey;
let gateway: SolPayGateway;

const wallet: PayingWallet = {
  publicKey: user.publicKey,
  async sendTransaction(tx: Transaction, conn: Connection) {
    tx.sign(user);
    return conn.sendRawTransaction(tx.serialize());
  },
};

async function airdrop(to: PublicKey, sol: number) {
  const sig = await connection.requestAirdrop(to, sol * LAMPORTS_PER_SOL);
  const bh = await connection.getLatestBlockhash();
  await connection.confirmTransaction({ signature: sig, ...bh }, "confirmed");
}

beforeAll(async () => {
  await airdrop(user.publicKey, 2);
  usdcMint = await createMint(connection, user, user.publicKey, null, 6);
  const ata = await getOrCreateAssociatedTokenAccount(connection, user, usdcMint, user.publicKey);
  await mintTo(connection, user, usdcMint, ata.address, user, 5_000_000);
  gateway = new SolPayGateway({ connection, treasury, usdcMint, cluster: "localnet", rpcUrl: RPC });
});

const fetcher = (r: Request) => gateway.handle(r);

describe("SolPay pay-per-call on a real Solana validator", () => {
  it("pays in SOL, verifies on-chain and returns a receipt", async () => {
    const before = await connection.getBalance(treasury);
    const steps: string[] = [];
    const out = await payAndCall({
      fetcher,
      baseUrl: "https://solpay.local",
      serviceId: "summarize",
      body: { input: "Solana is fast. Solana is cheap. Micropayments on Solana enable pay-per-call AI. Cats sleep a lot." },
      asset: "SOL",
      connection,
      wallet,
      onStep: (s) => steps.push(s),
    });
    expect(steps).toEqual(["quote", "sign", "confirm", "verify", "done"]);
    expect(out.receipt.payer).toBe(user.publicKey.toBase58());
    expect(BigInt(out.receipt.amount)).toBeGreaterThanOrEqual(100_000n);
    expect(String(out.result.summary)).toContain("Solana");
    const after = await connection.getBalance(treasury);
    expect(after - before).toBe(Number(out.receipt.amount));

    const sigs = await connection.getSignaturesForAddress(user.publicKey, { limit: 10 });
    const hit = sigs.find((s) => s.signature === out.receipt.signature);
    expect(parseMemo(hit?.memo)?.serviceId).toBe("summarize");
  });

  it("pays in USDC (SPL TransferChecked to the treasury ATA)", async () => {
    const out = await payAndCall({
      fetcher,
      baseUrl: "https://solpay.local",
      serviceId: "sentiment",
      body: { input: "SolPay is amazing and fast!" },
      asset: "USDC",
      connection,
      wallet,
    });
    expect(out.receipt).toMatchObject({ asset: "USDC", amount: "10000" });
    expect(out.result.label).toBe("positive");
  });

  it("rejects replaying a paid signature for a fresh challenge", async () => {
    const body = JSON.stringify({ input: "replay me", asset: "SOL" });
    const first = await payAndCall({ fetcher, baseUrl: "https://solpay.local", serviceId: "keywords", body: { input: "replay me" }, asset: "SOL", connection, wallet });
    const q = await gateway.handle(new Request("https://solpay.local/api/services/keywords", { method: "POST", body }));
    const { accepts } = await q.json();
    const { encodeHeader } = await import("../../lib/x402");
    const r = await gateway.handle(
      new Request("https://solpay.local/api/services/keywords", {
        method: "POST",
        body,
        headers: { "X-PAYMENT": encodeHeader({ x402Version: 1, scheme: "exact", network: "solana-localnet", nonce: accepts[0].nonce, signature: first.receipt.signature, payer: "x" }) },
      }),
    );
    expect(r.status).toBe(409);
  });
});
