# SolPay — pay-per-call AI services on Solana

**Pay per call, not per month.** SolPay is a web app where you pay a few cents in **USDC or SOL per AI task** instead of a
subscription. Every call follows an **x402-style** flow (`402 Payment Required` → on-chain Solana payment → verified result),
and every call leaves a **public on-chain receipt** on Solana devnet.

Built for the **Dev3pack Global Hackathon 2026 — Best App Overall on Solana**. MIT licensed.

| | |
|---|---|
| Services | Summarise · Translate (EN→ES/FR/DE) · Sentiment · Keywords · Image caption |
| Prices | $0.01–$0.05 in devnet USDC, or 0.00005–0.00025 SOL |
| Wallets | Phantom / Solflare / Backpack (Wallet Standard) or the built-in **SolPay Demo Wallet** (browser burner) |
| Chain | Solana **devnet** (default) or a local `solana-test-validator` |
| AI | Runs with **no paid API key**: on-device models + the free, keyless MyMemory translation API |

## How it works

```
Browser ──POST /api/services/summarize──────────────▶ x402 gateway
        ◀─402 { accepts:[{ asset, payTo, maxAmountRequired, memo:"solpay:v1:summarize:<inputHash>:<nonce>" }] }
Wallet  ──signs 1 tx: SOL transfer | USDC TransferChecked → treasury  +  SPL Memo(memo)──▶ Solana devnet
Browser ──POST …  X-PAYMENT: base64{ signature, nonce }─▶ gateway
                                gateway: getParsedTransaction(signature) → checks success, recipient,
                                amount ≥ price, memo == challenge memo, nonce/signature never used
        ◀─200 { result, receipt }  X-PAYMENT-RESPONSE: base64(receipt)
```

* The **memo binds the payment to the exact request** (service + SHA-256 of the input + one-time nonce), so a payment
  can't be reused for a different input or replayed (`409`).
* **History is rebuilt from the chain**: `getSignaturesForAddress(wallet)` returns the memo of each tx, so "My paid
  calls" marks each local entry `✓ memo found` and also recovers calls made from other devices.
* **Network activity** lists every SolPay payment to the treasury (SOL account + its USDC token account), read live.
* Remove Solana and nothing works: the gateway refuses to run a service until it has seen a valid payment on-chain.

Code map: `lib/x402.ts` (protocol types, memo, headers) · `lib/gateway.ts` (resource server, Fetch API
`Request → Response`) · `lib/client.ts` (402 → pay → retry loop) · `lib/payment.ts` (tx builder) · `lib/verify.ts`
(on-chain verification) · `lib/ai/*` (services) · `lib/demoWallet.ts` (burner adapter) · `components/App.tsx` (UI) ·
`server/gateway-server.ts` (optional standalone HTTP gateway).

## What is on-chain vs simulated (honest note)

| Part | Status |
|---|---|
| Payment transactions (SOL transfer / USDC SPL `TransferChecked` + SPL Memo) | **Real**, on Solana devnet (or a local validator) |
| Payment verification (amount, recipient, memo, success) | **Real** — reads the confirmed tx from the RPC |
| Receipts, Explorer links, history recovery from memos, treasury activity | **Real** chain data |
| USDC | Circle's official **devnet** USDC mint `4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU` (test token, no value) |
| The x402 gateway | In the static demo it runs **inside the browser** (same code as the optional Node server). Replay state is in `localStorage`, so it is a demo of the protocol, not a trust boundary. Run `npm run gateway` for a real HTTP 402 server. |
| AI models | Lightweight **on-device** heuristics (extractive summariser, lexicon sentiment, RAKE keywords, colour/scene captioner). Translation uses the free MyMemory API, falling back to a small glossary. They are deliberately simple so the demo needs no paid key. |
| Treasury | Defaults to a **keyless PDA** (`findProgramAddress(["solpay-treasury-v1"], Memo program)`) so the repo ships no private key; funds sent there can't be withdrawn (devnet test tokens only). Set `NEXT_PUBLIC_SOLPAY_TREASURY` to your own devnet address to receive payments. The first SOL payment to a brand-new treasury adds a one-time rent-exempt deposit (~0.00089 SOL), shown on the receipt. |
| x402 | "x402-style": follows the 402 / `X-PAYMENT` / `X-PAYMENT-RESPONSE` shape with a Solana `exact` scheme; it is not wire-compatible with the Coinbase x402 facilitator. |

No mainnet, no real funds, no paid services or API keys.

## Run it locally

Requirements: Node 22+, npm.

```bash
git clone https://github.com/ZQ051031/dev3pack-global-hackathon-2026.git
cd dev3pack-global-hackathon-2026
npm ci
npm run dev            # http://localhost:3000  (Solana devnet)
```

Get test funds (free):

1. Connect a wallet — Phantom/Solflare switched to **Devnet**, or choose **SolPay Demo Wallet** in the wallet menu
   (a burner key generated in your browser and stored in `localStorage`; devnet only).
2. Copy your address (click **copy**) and request devnet SOL at <https://faucet.solana.com>
   (the in-app **Airdrop 1 SOL** button uses the RPC faucet, which the public devnet endpoint has closed; it works on localnet).
3. Optional, for USDC payments: request **Solana Devnet** USDC at <https://faucet.circle.com>.

Static production build: `npm run build` → `out/` (serve with `npm start`, i.e. `npx serve out`).

### Fully offline demo on a local validator (no faucet needed)

```bash
sh -c "$(curl -sSfL https://release.anza.xyz/stable/install)"   # Solana CLI (once)
solana-test-validator --reset                                     # shell 1
NEXT_PUBLIC_SOLANA_CLUSTER=localnet npm run dev                   # shell 2
```

On localnet the **Airdrop 1 SOL** button works. For USDC on localnet create a mint (`spl-token create-token --decimals 6`)
and set `NEXT_PUBLIC_USDC_MINT=<mint>`.

### Optional: real HTTP x402 gateway

```bash
npm run gateway                                         # http://localhost:8402 (devnet)
NEXT_PUBLIC_GATEWAY_URL=http://localhost:8402 npm run dev
curl -s -X POST localhost:8402/api/services/sentiment -H 'content-type: application/json' -d '{"input":"I love it"}' -w '\n%{http_code}\n'
# -> 402 with the Solana payment requirements
```

### Configuration (`NEXT_PUBLIC_*` are build-time)

| Variable | Default |
|---|---|
| `NEXT_PUBLIC_SOLANA_CLUSTER` | `devnet` (`localnet` also supported) |
| `NEXT_PUBLIC_SOLANA_RPC` | `https://api.devnet.solana.com` / `http://127.0.0.1:8899` |
| `NEXT_PUBLIC_USDC_MINT` | Circle devnet USDC |
| `NEXT_PUBLIC_SOLPAY_TREASURY` | keyless PDA (see above) |
| `NEXT_PUBLIC_GATEWAY_URL` | empty → in-browser gateway |
| `NEXT_PUBLIC_BASE_PATH` | empty (set to `/<repo>` for GitHub Pages) |

## Tests

```bash
npm test                 # unit: x402 helpers, AI services, on-chain verifier, gateway 402/replay logic
npm run typecheck
# real on-chain tests (needs `solana-test-validator --reset` running):
npm run test:onchain     # pays SOL + USDC through the gateway, verifies on-chain, rejects replays
npm run e2e              # builds the app for localnet and drives Chrome: demo wallet → airdrop → 3 paid calls → history
```

`npm run e2e` uses `playwright-core` with a local Chrome (`CHROME_PATH=/path/to/chrome` to override) and writes screenshots to `artifacts/`.

## Deploy (free)

`.github/workflows/pages.yml` builds the static export and deploys it to GitHub Pages on every push to `main`.
One-time setup by the repo owner: **Settings → Pages → Source: GitHub Actions**, then re-run the workflow.
The site is then served at `https://zq051031.github.io/dev3pack-global-hackathon-2026/`.

## Demo script

See [DEMO.md](DEMO.md) (under 3 minutes).

## License

[MIT](LICENSE)
