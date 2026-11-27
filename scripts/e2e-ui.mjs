/**
 * Full UI end-to-end run against a local Solana validator (no browser extension needed):
 *   1. solana-test-validator --reset   (separate shell)
 *   2. npm run e2e
 * Creates a mock USDC mint, builds the static app for localnet, serves it, then drives Chrome:
 * connect SolPay Demo Wallet → airdrop → pay SOL (summarise) → pay USDC (translate) → pay SOL (caption)
 * → checks receipts on-chain and the history/network tables. Screenshots go to artifacts/.
 */
import { spawnSync } from "node:child_process";
import { createServer } from "node:http";
import { existsSync, mkdirSync, readFileSync, statSync } from "node:fs";
import { extname, join } from "node:path";
import { globSync } from "node:fs";
import { chromium } from "playwright-core";
import { Connection, Keypair, LAMPORTS_PER_SOL, PublicKey } from "@solana/web3.js";
import { createMint, getOrCreateAssociatedTokenAccount, mintTo } from "@solana/spl-token";

const RPC = process.env.SOLPAY_TEST_RPC ?? "http://127.0.0.1:8899";
const PORT = 4173;
const conn = new Connection(RPC, "confirmed");
mkdirSync("artifacts", { recursive: true });

const authority = Keypair.generate();
const fund = async (to, sol) => {
  const sig = await conn.requestAirdrop(to, sol * LAMPORTS_PER_SOL);
  await conn.confirmTransaction({ signature: sig, ...(await conn.getLatestBlockhash()) }, "confirmed");
};
await fund(authority.publicKey, 2);
const mint = await createMint(conn, authority, authority.publicKey, null, 6);
console.log("mock USDC mint", mint.toBase58());

if (!process.env.SKIP_BUILD) {
  const r = spawnSync("npx", ["next", "build"], {
    stdio: "inherit",
    env: { ...process.env, NEXT_PUBLIC_SOLANA_CLUSTER: "localnet", NEXT_PUBLIC_SOLANA_RPC: RPC, NEXT_PUBLIC_USDC_MINT: mint.toBase58() },
  });
  if (r.status !== 0) process.exit(r.status ?? 1);
}

const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml", ".txt": "text/plain" };
const server = createServer((req, res) => {
  let p = join("out", decodeURIComponent(new URL(req.url, "http://x").pathname));
  if (existsSync(p) && statSync(p).isDirectory()) p = join(p, "index.html");
  if (!existsSync(p)) return res.writeHead(404).end("not found");
  res.writeHead(200, { "content-type": types[extname(p)] ?? "application/octet-stream" }).end(readFileSync(p));
}).listen(PORT);

const executablePath =
  process.env.CHROME_PATH ?? globSync("/opt/.devin/chrome/chrome/linux-*/chrome-linux64/chrome")[0] ?? "/usr/bin/google-chrome";
const browser = await chromium.launch({ executablePath, headless: true });
const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
page.on("pageerror", (e) => console.error("pageerror:", e.message));

const shot = (n) => page.screenshot({ path: `artifacts/${n}.png`, fullPage: true });
const ok = (cond, msg) => {
  if (!cond) throw new Error("ASSERTION FAILED: " + msg);
  console.log("✓", msg);
};

try {
  await page.goto(`http://localhost:${PORT}/`);
  await page.getByText("Pay per call").waitFor();
  await page.getByRole("button", { name: /Select Wallet/i }).click();
  await page.getByRole("button", { name: /SolPay Demo Wallet/ }).click();
  await page.getByTestId("walletbar").waitFor();
  const address = await page.getByTestId("wallet-address").getAttribute("title");
  ok(!!address, `demo wallet connected: ${address}`);

  await page.getByTestId("airdrop").click();
  await page.getByTestId("faucet-msg").filter({ hasText: "Airdrop received" }).waitFor({ timeout: 30_000 });
  const ata = await getOrCreateAssociatedTokenAccount(conn, authority, mint, new PublicKey(address));
  await mintTo(conn, authority, mint, ata.address, authority, 1_000_000);
  await page.getByTestId("refresh-balances").click();
  await page.waitForFunction(() => document.querySelector('[data-testid="usdc-balance"]')?.textContent === "1.00");
  ok(true, "wallet funded with 1 SOL + 1 mock USDC");
  await shot("01-connected");

  const payAndWait = async (label) => {
    await page.getByTestId("pay-button").click();
    await page.getByTestId("receipt").waitFor({ timeout: 60_000 });
    const memo = await page.getByTestId("receipt-memo").textContent();
    const href = await page.getByTestId("receipt-link").getAttribute("href");
    const sig = href.split("/tx/")[1].split("?")[0];
    const tx = await conn.getParsedTransaction(sig, { commitment: "confirmed", maxSupportedTransactionVersion: 0 });
    const memos = tx.transaction.message.instructions.filter((i) => i.program === "spl-memo").map((i) => i.parsed);
    ok(!tx.meta.err && memos.includes(memo), `${label}: tx ${sig.slice(0, 8)}… confirmed on-chain with memo ${memo}`);
    return sig;
  };

  await page.getByTestId("service-summarize").click();
  await payAndWait("summarise paid in SOL");
  ok((await page.getByTestId("output-main").textContent()).length > 40, "summary returned");
  await shot("02-summarise-receipt");

  await page.getByTestId("service-translate").click();
  await page.getByTestId("asset-USDC").click();
  await payAndWait("translate paid in USDC");
  ok((await page.getByTestId("output-main").textContent()).length > 5, `translation: ${await page.getByTestId("output-main").textContent()}`);
  ok((await page.getByTestId("receipt-amount").textContent()).startsWith("0.03 USDC"), "charged 0.03 USDC");
  await shot("03-translate-usdc");

  await page.getByTestId("service-caption").click();
  await page.getByTestId("asset-SOL").click();
  await page.getByTestId("sample-sunset").click();
  await payAndWait("caption paid in SOL");
  ok(/image dominated by/.test(await page.getByTestId("output-main").textContent()), "caption returned");
  await shot("04-caption");

  await page.waitForTimeout(2000);
  await page.getByTestId("sync-chain").click();
  await page.waitForFunction(() => document.querySelectorAll('[data-testid="history-table"] tbody tr').length >= 3);
  await page.getByText("✓ memo found").first().waitFor({ timeout: 15_000 });
  ok((await page.getByText("✓ memo found").count()) >= 3, "history shows 3 paid calls verified from chain memos");

  await page.getByTestId("tab-network").click();
  await page.getByTestId("sync-chain").click();
  await page.getByTestId("network-table").waitFor({ timeout: 15_000 });
  ok((await page.locator('[data-testid="network-table"] tbody tr').count()) >= 2, "treasury network activity lists the payments");
  await shot("05-history-network");
  console.log("\nE2E PASSED");
} catch (e) {
  await shot("failure");
  console.error(e);
  process.exitCode = 1;
} finally {
  await browser.close();
  server.close();
}
