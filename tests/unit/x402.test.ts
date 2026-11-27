import { describe, expect, it } from "vitest";
import { decodeHeader, encodeHeader, encodeMemo, hashInput, parseMemo, randomNonce } from "../../lib/x402";
import { defaultTreasury, explorerTxUrl } from "../../lib/config";
import { formatAmount, priceFor, SERVICES } from "../../lib/services";

describe("x402 helpers", () => {
  it("round-trips the on-chain memo", async () => {
    const h = await hashInput("hello");
    const n = randomNonce();
    const memo = encodeMemo("summarize", h, n);
    expect(memo).toBe(`solpay:v1:summarize:${h}:${n}`);
    expect(parseMemo(memo)).toEqual({ serviceId: "summarize", inputHash: h, nonce: n });
    // getSignaturesForAddress prefixes memos with their length
    expect(parseMemo(`[55] ${memo}`)?.nonce).toBe(n);
    expect(parseMemo("random memo")).toBeNull();
    expect(parseMemo("solpay:v1:x:zz:yy")).toBeNull();
  });

  it("hashes deterministically", async () => {
    expect(await hashInput("abc")).toBe(await hashInput("abc"));
    expect(await hashInput("abc")).not.toBe(await hashInput("abd"));
    expect(await hashInput("abc")).toMatch(/^[0-9a-f]{16}$/);
  });

  it("round-trips base64 JSON headers including unicode", () => {
    const v = { a: 1, s: "héllo 文" };
    expect(decodeHeader(encodeHeader(v))).toEqual(v);
  });

  it("derives a stable keyless default treasury", () => {
    expect(defaultTreasury().toBase58()).toBe(defaultTreasury().toBase58());
    expect(explorerTxUrl("sig", "devnet")).toContain("cluster=devnet");
    expect(explorerTxUrl("sig", "localnet", "http://127.0.0.1:8899")).toContain("customUrl=http%3A%2F%2F127.0.0.1%3A8899");
  });

  it("prices every service in cents and fractions of SOL", () => {
    for (const s of SERVICES) {
      expect(Number(priceFor(s, "USDC"))).toBeLessThanOrEqual(100_000);
      expect(Number(priceFor(s, "SOL"))).toBeLessThan(1_000_000);
    }
    expect(formatAmount(20_000, "USDC")).toBe("0.02 USDC");
    expect(formatAmount(100_000, "SOL")).toBe("0.0001 SOL");
  });
});
