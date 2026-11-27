# SolPay — demo script (≈2:45)

**Prep (before recording):** open the app (live link or `npm run dev`), connect **SolPay Demo Wallet** (or Phantom on
devnet), fund it with devnet SOL from faucet.solana.com and, optionally, devnet USDC from faucet.circle.com. Make one
throwaway call so the treasury rent deposit is already paid.

| Time | Show | Say |
|---|---|---|
| 0:00–0:20 | Landing page | "AI tools force you into $20/month subscriptions even if you need three calls. SolPay lets you pay a few cents per call on Solana — no account, no subscription." |
| 0:20–0:40 | Wallet bar, catalogue | "I'm connected with a devnet wallet. Each service has a per-call price in USDC or SOL: summarise 2 cents, translate 3 cents, caption 5 cents." |
| 0:40–1:15 | Summarise → **Pay 0.0001 SOL & run**; watch the 5 steps | "The gateway answers HTTP 402 with payment requirements and a one-time memo. My wallet signs one transaction — transfer plus memo. The gateway reads it from Solana, checks amount, recipient and memo, and only then runs the model." |
| 1:15–1:40 | Receipt card → click signature → Solana Explorer | "Here's the receipt. In Explorer you can see the transfer to the treasury and the memo `solpay:v1:summarize:<input hash>:<nonce>` binding the payment to this exact request." |
| 1:40–2:05 | Translate, switch to **USDC**, pay; then Image caption → Sample: sunset → pay | "Same flow with devnet USDC — an SPL TransferChecked. And an image caption, paid in SOL." |
| 2:05–2:30 | **My paid calls** → Sync from chain; **Network activity** tab | "History is rebuilt from the chain: every payment carries its memo, so calls are verifiable and recoverable from any device. Network activity shows every payment to the treasury." |
| 2:30–2:45 | README honest-note table / repo | "Payments and verification are real on devnet; the AI is lightweight and key-free so anyone can run it. Open source, MIT. Pay per call, not per month." |
