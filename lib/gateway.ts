import type { Connection, PublicKey } from "@solana/web3.js";
import { canonicalInput, runService, validateInput, type ServiceRequestBody } from "./ai";
import { explorerTxUrl, type Cluster } from "./config";
import { getService, priceFor, SERVICES, type Asset } from "./services";
import { fetchAndVerifyPayment, type VerifyResult } from "./verify";
import {
  decodeHeader,
  encodeHeader,
  encodeMemo,
  hashInput,
  PAYMENT_HEADER,
  PAYMENT_RESPONSE_HEADER,
  randomNonce,
  X402_VERSION,
  type PaymentPayload,
  type PaymentRequirements,
  type Receipt,
} from "./x402";

export interface KVStore {
  get(key: string): string | null | Promise<string | null>;
  set(key: string, value: string): void | Promise<void>;
}

export class MemoryStore implements KVStore {
  private m = new Map<string, string>();
  get(k: string) {
    return this.m.get(k) ?? null;
  }
  set(k: string, v: string) {
    this.m.set(k, v);
  }
}

export interface GatewayOptions {
  connection: Connection;
  treasury: PublicKey;
  usdcMint: PublicKey;
  cluster: Cluster;
  rpcUrl: string;
  store?: KVStore;
  challengeTtlMs?: number;
  verify?: (signature: string, req: PaymentRequirements) => Promise<VerifyResult>;
}

export interface ServiceCallBody extends ServiceRequestBody {
  asset?: Asset;
}

const json = (status: number, body: unknown, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", ...headers } });

/**
 * x402-style resource server. Runs in the browser (static demo) or behind node:http
 * (server/gateway-server.ts) — same code, standard Fetch API Request/Response.
 */
export class SolPayGateway {
  private store: KVStore;
  private ttl: number;
  constructor(private opts: GatewayOptions) {
    this.store = opts.store ?? new MemoryStore();
    this.ttl = opts.challengeTtlMs ?? 10 * 60_000;
  }

  get network(): `solana-${Cluster}` {
    return `solana-${this.opts.cluster}`;
  }

  async handle(req: Request): Promise<Response> {
    const url = new URL(req.url);
    const path = url.pathname.replace(/\/+$/, "");
    if (req.method === "GET" && path.endsWith("/api/services")) {
      return json(200, {
        network: this.network,
        payTo: this.opts.treasury.toBase58(),
        usdcMint: this.opts.usdcMint.toBase58(),
        services: SERVICES,
      });
    }
    const m = path.match(/\/api\/services\/([a-z]+)$/);
    if (req.method !== "POST" || !m) return json(404, { error: "Not found" });
    const service = getService(m[1]);
    if (!service) return json(404, { error: `Unknown service ${m[1]}` });

    let body: ServiceCallBody;
    try {
      body = (await req.json()) as ServiceCallBody;
    } catch {
      return json(400, { error: "Body must be JSON" });
    }
    const invalid = validateInput(service.id, body);
    if (invalid) return json(400, { error: invalid });
    const asset: Asset = body.asset === "USDC" ? "USDC" : "SOL";
    const inputHash = await hashInput(canonicalInput(body));

    const header = req.headers.get(PAYMENT_HEADER);
    if (!header) {
      const nonce = randomNonce();
      const requirements: PaymentRequirements = {
        x402Version: X402_VERSION,
        scheme: "exact",
        network: this.network,
        resource: `${url.origin}${path}`,
        description: `${service.name} — one call`,
        serviceId: service.id,
        asset,
        mint: asset === "USDC" ? this.opts.usdcMint.toBase58() : undefined,
        payTo: this.opts.treasury.toBase58(),
        maxAmountRequired: priceFor(service, asset).toString(),
        inputHash,
        nonce,
        memo: encodeMemo(service.id, inputHash, nonce),
        expiresAt: Date.now() + this.ttl,
      };
      await this.store.set(`challenge:${nonce}`, JSON.stringify(requirements));
      return json(402, { x402Version: X402_VERSION, error: "Payment required", accepts: [requirements] });
    }

    let payload: PaymentPayload;
    try {
      payload = decodeHeader<PaymentPayload>(header);
    } catch {
      return json(400, { error: "Malformed X-PAYMENT header" });
    }
    const raw = await this.store.get(`challenge:${payload.nonce}`);
    if (!raw) return json(402, { error: "Unknown or expired payment challenge" });
    const requirements = JSON.parse(raw) as PaymentRequirements;
    if (await this.store.get(`used:${payload.nonce}`)) return json(409, { error: "Payment already used (replay rejected)" });
    if (await this.store.get(`sig:${payload.signature}`)) return json(409, { error: "Signature already used (replay rejected)" });
    if (Date.now() > requirements.expiresAt) return json(402, { error: "Payment challenge expired" });
    if (requirements.serviceId !== service.id || requirements.inputHash !== inputHash) {
      return json(400, { error: "Payment was made for a different request" });
    }

    const verify =
      this.opts.verify ?? ((sig: string, r: PaymentRequirements) => fetchAndVerifyPayment(this.opts.connection, sig, r));
    const result = await verify(payload.signature, requirements);
    if (!result.ok) return json(402, { error: `Payment not verified: ${result.reason}`, accepts: [requirements] });

    await this.store.set(`used:${payload.nonce}`, payload.signature);
    await this.store.set(`sig:${payload.signature}`, payload.nonce);

    const output = await runService(service.id, body);
    const receipt: Receipt = {
      serviceId: service.id,
      signature: payload.signature,
      payer: result.payer,
      payTo: requirements.payTo,
      asset: requirements.asset,
      amount: result.amount.toString(),
      memo: requirements.memo,
      slot: result.slot,
      blockTime: result.blockTime,
      network: this.network,
      explorerUrl: explorerTxUrl(payload.signature, this.opts.cluster, this.opts.rpcUrl),
    };
    return json(200, { result: output, receipt }, { [PAYMENT_RESPONSE_HEADER]: encodeHeader(receipt) });
  }
}
