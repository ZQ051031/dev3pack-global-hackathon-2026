/**
 * Optional standalone x402 gateway over real HTTP (same SolPayGateway class as the in-browser demo).
 *   npm run gateway            # http://localhost:8402, devnet
 *   NEXT_PUBLIC_GATEWAY_URL=http://localhost:8402 npm run dev
 * Env: SOLPAY_RPC, SOLPAY_CLUSTER (devnet|localnet), SOLPAY_TREASURY, SOLPAY_USDC_MINT, PORT.
 */
import { createServer } from "node:http";
import { Connection, PublicKey } from "@solana/web3.js";
import { SolPayGateway } from "../lib/gateway";
import { defaultTreasury, DEVNET_USDC_MINT, type Cluster } from "../lib/config";

const cluster: Cluster = process.env.SOLPAY_CLUSTER === "localnet" ? "localnet" : "devnet";
const rpcUrl = process.env.SOLPAY_RPC ?? (cluster === "localnet" ? "http://127.0.0.1:8899" : "https://api.devnet.solana.com");
const port = Number(process.env.PORT ?? 8402);
const gateway = new SolPayGateway({
  connection: new Connection(rpcUrl, "confirmed"),
  treasury: process.env.SOLPAY_TREASURY ? new PublicKey(process.env.SOLPAY_TREASURY) : defaultTreasury(),
  usdcMint: new PublicKey(process.env.SOLPAY_USDC_MINT ?? DEVNET_USDC_MINT),
  cluster,
  rpcUrl,
});

const cors = {
  "access-control-allow-origin": "*",
  "access-control-allow-headers": "content-type, x-payment",
  "access-control-expose-headers": "x-payment-response",
  "access-control-allow-methods": "GET, POST, OPTIONS",
};

createServer(async (req, res) => {
  if (req.method === "OPTIONS") {
    res.writeHead(204, cors).end();
    return;
  }
  const chunks: Buffer[] = [];
  for await (const c of req) chunks.push(c as Buffer);
  const headers = new Headers();
  for (const [k, v] of Object.entries(req.headers)) if (typeof v === "string") headers.set(k, v);
  const request = new Request(`http://localhost:${port}${req.url}`, {
    method: req.method,
    headers,
    body: req.method === "GET" || req.method === "HEAD" ? undefined : Buffer.concat(chunks),
  });
  try {
    const response = await gateway.handle(request);
    const out: Record<string, string> = { ...cors };
    response.headers.forEach((v, k) => (out[k] = v));
    res.writeHead(response.status, out).end(Buffer.from(await response.arrayBuffer()));
    console.log(`${req.method} ${req.url} -> ${response.status}`);
  } catch (e) {
    res.writeHead(500, { ...cors, "content-type": "application/json" }).end(JSON.stringify({ error: String(e) }));
  }
}).listen(port, () => console.log(`SolPay x402 gateway on http://localhost:${port} (${cluster}, ${rpcUrl})`));
