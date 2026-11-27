import { describe, expect, it, vi } from "vitest";
import { Connection, Keypair } from "@solana/web3.js";
import { SolPayGateway } from "../../lib/gateway";
import { decodeHeader, encodeHeader, PAYMENT_HEADER, type PaymentRequirements, type Receipt } from "../../lib/x402";

const treasury = Keypair.generate().publicKey;
const usdcMint = Keypair.generate().publicKey;

function makeGateway(ok = true) {
  const verify = vi.fn(async () =>
    ok ? { ok: true as const, amount: 100_000n, payer: "Payer111", slot: 7, blockTime: 1 } : { ok: false as const, reason: "nope" },
  );
  const gw = new SolPayGateway({
    connection: new Connection("http://127.0.0.1:1"),
    treasury,
    usdcMint,
    cluster: "devnet",
    rpcUrl: "https://api.devnet.solana.com",
    verify,
  });
  return { gw, verify };
}

const call = (gw: SolPayGateway, body: object, headers: Record<string, string> = {}) =>
  gw.handle(new Request("https://solpay.local/api/services/sentiment", { method: "POST", headers, body: JSON.stringify(body) }));

const pay = (req: PaymentRequirements, signature = "sig1") =>
  encodeHeader({ x402Version: 1, scheme: "exact", network: req.network, nonce: req.nonce, signature, payer: "Payer111" });

describe("x402 gateway", () => {
  it("lists the catalogue", async () => {
    const { gw } = makeGateway();
    const r = await gw.handle(new Request("https://solpay.local/api/services"));
    const body = await r.json();
    expect(body.services).toHaveLength(5);
    expect(body.payTo).toBe(treasury.toBase58());
  });

  it("returns 402 with Solana payment requirements, then serves after verified payment", async () => {
    const { gw, verify } = makeGateway();
    const body = { input: "I love it", asset: "SOL" };
    const r1 = await call(gw, body);
    expect(r1.status).toBe(402);
    const { accepts } = (await r1.json()) as { accepts: PaymentRequirements[] };
    expect(accepts[0]).toMatchObject({ scheme: "exact", network: "solana-devnet", asset: "SOL", payTo: treasury.toBase58(), maxAmountRequired: "50000" });
    expect(accepts[0].memo).toMatch(/^solpay:v1:sentiment:[0-9a-f]{16}:[0-9a-f]{16}$/);

    const r2 = await call(gw, body, { [PAYMENT_HEADER]: pay(accepts[0]) });
    expect(r2.status).toBe(200);
    const out = (await r2.json()) as { result: { label: string }; receipt: Receipt };
    expect(out.result.label).toBe("positive");
    expect(out.receipt).toMatchObject({ signature: "sig1", asset: "SOL", serviceId: "sentiment" });
    expect(decodeHeader<Receipt>(r2.headers.get("X-PAYMENT-RESPONSE")!).signature).toBe("sig1");
    expect(verify).toHaveBeenCalledOnce();

    const replay = await call(gw, body, { [PAYMENT_HEADER]: pay(accepts[0]) });
    expect(replay.status).toBe(409);
  });

  it("quotes USDC with the configured mint", async () => {
    const { gw } = makeGateway();
    const { accepts } = await (await call(gw, { input: "x", asset: "USDC" })).json();
    expect(accepts[0]).toMatchObject({ asset: "USDC", mint: usdcMint.toBase58(), maxAmountRequired: "10000" });
  });

  it("rejects a payment reused for different input, unknown nonces, and failed verification", async () => {
    const { gw } = makeGateway();
    const { accepts } = await (await call(gw, { input: "first" })).json();
    expect((await call(gw, { input: "second" }, { [PAYMENT_HEADER]: pay(accepts[0]) })).status).toBe(400);
    const fake = { ...accepts[0], nonce: "0000000000000000" };
    expect((await call(gw, { input: "first" }, { [PAYMENT_HEADER]: pay(fake) })).status).toBe(402);

    const bad = makeGateway(false).gw;
    const { accepts: a2 } = await (await call(bad, { input: "first" })).json();
    const r = await call(bad, { input: "first" }, { [PAYMENT_HEADER]: pay(a2[0]) });
    expect(r.status).toBe(402);
    expect((await r.json()).error).toMatch(/not verified/);
  });

  it("rejects empty input with 400 before quoting", async () => {
    const { gw } = makeGateway();
    expect((await call(gw, { input: "  " })).status).toBe(400);
  });
});
