# SolPay — Dev3pack Global Hackathon 2026 submission

**Project title:** SolPay — pay-per-call AI services on Solana

**Track:** Best App Overall on Solana

**Description:** SolPay replaces AI subscriptions with micropayments: users browse a catalogue of AI services
(summarise, translate, sentiment, keywords, image caption), connect a Solana wallet and pay a few cents in USDC or SOL
for each individual call. Every request follows an x402-style flow — the service answers `402 Payment Required` with
Solana payment requirements, the wallet signs a single transaction (SOL transfer or USDC `TransferChecked` plus an SPL
Memo that binds the payment to the exact request and a one-time nonce), and the gateway verifies the confirmed
transaction on Solana devnet before running the model and returning the result with a receipt. Every call therefore has
a public on-chain receipt (viewable in Solana Explorer), replayed or mismatched payments are rejected, and the user's
call history can be rebuilt from chain memos alone. The AI runs without any paid API key (on-device models plus the free
MyMemory translation API), so the whole demo runs end to end for free on devnet.

**Repository (open source, MIT):** https://github.com/ZQ051031/dev3pack-global-hackathon-2026

**Demo link:** https://zq051031.github.io/dev3pack-global-hackathon-2026/ — live once GitHub Pages is enabled for the repo
(Settings → Pages → Source: GitHub Actions). If it is not live, run locally (below).

**How to run:**

```bash
git clone https://github.com/ZQ051031/dev3pack-global-hackathon-2026.git
cd dev3pack-global-hackathon-2026
npm ci
npm run dev        # http://localhost:3000, Solana devnet
```

1. Click **Select Wallet** → **SolPay Demo Wallet** (free burner, devnet only) or Phantom/Solflare on Devnet.
2. Fund the address with devnet SOL at https://faucet.solana.com (and optional devnet USDC at https://faucet.circle.com).
3. Pick a service → **Pay & run** → open the on-chain receipt in Solana Explorer → check **My paid calls**.

Offline alternative: `solana-test-validator --reset` + `NEXT_PUBLIC_SOLANA_CLUSTER=localnet npm run dev` (in-app airdrop works).

**Tech:** Next.js 14 (static export), React 18, @solana/web3.js, @solana/spl-token, Solana Wallet Adapter, SPL Memo, Vitest, Playwright.

**What's real vs simulated:** payments, verification, receipts and history are real devnet transactions; the x402
gateway runs in the browser in the static demo (an optional Node HTTP gateway is included); the AI models are
lightweight on-device heuristics. Details in the README's "honest note".
