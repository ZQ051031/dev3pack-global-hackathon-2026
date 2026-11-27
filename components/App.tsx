"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useConnection, useWallet } from "@solana/wallet-adapter-react";
import { WalletMultiButton } from "@solana/wallet-adapter-react-ui";
import { LAMPORTS_PER_SOL } from "@solana/web3.js";
import { getAssociatedTokenAddressSync } from "@solana/spl-token";
import Providers from "./Providers";
import ResultView from "./ResultView";
import {
  CLUSTER,
  DEVNET_USDC_MINT,
  explorerAddressUrl,
  explorerTxUrl,
  GATEWAY_URL,
  RPC_URL,
  TREASURY,
  USDC_MINT,
} from "@/lib/config";
import { SERVICES, formatAmount, priceFor, type Asset, type Service } from "@/lib/services";
import { SolPayGateway } from "@/lib/gateway";
import { LocalStorageStore } from "@/lib/browserStore";
import { payAndCall, type PaidCallResult, type Step } from "@/lib/client";
import { getUsdcBalance } from "@/lib/payment";
import { fetchChainCalls, loadHistory, saveHistoryEntry, type ChainCall, type HistoryEntry } from "@/lib/history";
import { sampleImage, fileToThumbnail, type SampleKind } from "@/lib/image";
import { LANGS, type Lang } from "@/lib/ai/translate";

const SAMPLES: Record<string, string> = {
  summarize:
    "Solana is a high-performance blockchain that settles transactions in about 400 milliseconds for a fraction of a cent. " +
    "Because fees are so low, it becomes practical to charge for software one request at a time. " +
    "Most AI products today force users into monthly subscriptions, even if they only need a handful of calls. " +
    "Pay-per-call pricing lets a student translate one paragraph or caption one photo and pay only a few cents. " +
    "The x402 pattern revives the HTTP 402 Payment Required status code so that any API can quote a price, accept a payment and return the result. " +
    "Every payment leaves a public receipt on-chain, which makes billing auditable by anyone.",
  translate: "Hello friends, thank you for trying this app. Pay per call, not per month!",
  sentiment: "I really love how fast and cheap this is, but the old subscription app was terrible and confusing.",
  keywords:
    "SolPay lets developers sell AI services with on-chain micropayments. Each API call is paid in USDC or SOL on Solana devnet, " +
    "and the payment memo binds the transaction to the exact request, so receipts are verifiable on-chain.",
};

const STEP_LABELS: { id: Step; label: string }[] = [
  { id: "quote", label: "402 quote" },
  { id: "sign", label: "Sign payment" },
  { id: "confirm", label: "Confirm on Solana" },
  { id: "verify", label: "Gateway verifies tx" },
  { id: "done", label: "Result + receipt" },
];

const short = (s: string, n = 4) => (s.length > 2 * n + 3 ? `${s.slice(0, n)}…${s.slice(-n)}` : s);

function Shell() {
  const { connection } = useConnection();
  const wallet = useWallet();
  const address = wallet.publicKey?.toBase58() ?? "";

  const gateway = useMemo(
    () =>
      GATEWAY_URL
        ? null
        : new SolPayGateway({
            connection,
            treasury: TREASURY,
            usdcMint: USDC_MINT,
            cluster: CLUSTER,
            rpcUrl: RPC_URL,
            store: new LocalStorageStore(),
          }),
    [connection],
  );
  const fetcher = useCallback((r: Request) => (gateway ? gateway.handle(r) : fetch(r)), [gateway]);
  const baseUrl = GATEWAY_URL || `${window.location.origin}/solpay-gateway`;

  const [service, setService] = useState<Service>(SERVICES[0]);
  const [asset, setAsset] = useState<Asset>("SOL");
  const [text, setText] = useState(SAMPLES.summarize);
  const [target, setTarget] = useState<Lang>("es");
  const [sentencesN, setSentencesN] = useState(2);
  const [image, setImage] = useState<{ input: unknown; previewUrl: string } | null>(null);
  const [step, setStep] = useState<Step | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [last, setLast] = useState<PaidCallResult | null>(null);
  const [sol, setSol] = useState<number | null>(null);
  const [usdc, setUsdc] = useState<number | null>(null);
  const [faucetMsg, setFaucetMsg] = useState<string | null>(null);
  const [history, setHistory] = useState<HistoryEntry[]>([]);
  const [chainCalls, setChainCalls] = useState<ChainCall[] | null>(null);
  const [network, setNetwork] = useState<ChainCall[] | null>(null);
  const [treasurySol, setTreasurySol] = useState<number | null>(null);
  const [tab, setTab] = useState<"mine" | "network">("mine");

  const refreshBalances = useCallback(async () => {
    if (!wallet.publicKey) return;
    try {
      const [l, u] = await Promise.all([connection.getBalance(wallet.publicKey), getUsdcBalance(connection, wallet.publicKey, USDC_MINT)]);
      setSol(l / LAMPORTS_PER_SOL);
      setUsdc(u);
    } catch {
      /* RPC hiccup */
    }
  }, [connection, wallet.publicKey]);

  const syncChain = useCallback(async () => {
    if (!wallet.publicKey) return;
    try {
      setChainCalls(await fetchChainCalls(connection, wallet.publicKey));
    } catch (e) {
      setError(`Could not read history from chain: ${(e as Error).message}`);
    }
  }, [connection, wallet.publicKey]);

  const syncNetwork = useCallback(async () => {
    try {
      const ata = getAssociatedTokenAddressSync(USDC_MINT, TREASURY, true);
      const [a, b, bal] = await Promise.all([
        fetchChainCalls(connection, TREASURY, 50),
        fetchChainCalls(connection, ata, 50).catch(() => []),
        connection.getBalance(TREASURY),
      ]);
      setNetwork([...a, ...b].sort((x, y) => y.slot - x.slot).filter((c, i, arr) => arr.findIndex((d) => d.signature === c.signature) === i));
      setTreasurySol(bal / LAMPORTS_PER_SOL);
    } catch {
      setNetwork([]);
    }
  }, [connection]);

  useEffect(() => {
    if (!address) {
      setHistory([]);
      setChainCalls(null);
      setSol(null);
      setUsdc(null);
      return;
    }
    setHistory(loadHistory(address));
    refreshBalances();
    syncChain();
  }, [address, refreshBalances, syncChain]);

  useEffect(() => {
    syncNetwork();
  }, [syncNetwork]);

  const pick = (s: Service) => {
    setService(s);
    setError(null);
    setStep(null);
    if (s.input === "text") setText(SAMPLES[s.id] ?? "");
    if (s.input === "image" && !image) setImage(sampleImage("landscape"));
  };

  const requestSol = async () => {
    if (!wallet.publicKey) return;
    setFaucetMsg("Requesting 1 SOL airdrop…");
    try {
      const sig = await connection.requestAirdrop(wallet.publicKey, LAMPORTS_PER_SOL);
      const bh = await connection.getLatestBlockhash();
      await connection.confirmTransaction({ signature: sig, ...bh }, "confirmed");
      setFaucetMsg("Airdrop received.");
      refreshBalances();
    } catch {
      setFaucetMsg(
        CLUSTER === "devnet"
          ? "The public devnet RPC faucet is closed/rate-limited. Copy your address and use faucet.solana.com (free)."
          : "Airdrop failed — is the local validator running?",
      );
    }
  };

  const run = async () => {
    if (!wallet.publicKey || !wallet.sendTransaction) {
      setError("Connect a wallet first (Phantom/Solflare on devnet, or the SolPay Demo Wallet).");
      return;
    }
    const input = service.input === "image" ? (image ? JSON.stringify(image.input) : "") : text;
    if (!input.trim()) {
      setError(service.input === "image" ? "Pick or upload an image first." : "Enter some text first.");
      return;
    }
    setBusy(true);
    setError(null);
    setLast(null);
    try {
      const options = service.id === "translate" ? { target } : service.id === "summarize" ? { sentences: sentencesN } : undefined;
      const res = await payAndCall({
        fetcher,
        baseUrl,
        serviceId: service.id,
        body: { input, options },
        asset,
        connection,
        wallet: { publicKey: wallet.publicKey, sendTransaction: (tx, conn) => wallet.sendTransaction(tx, conn) },
        onStep: (s) => setStep(s),
      });
      setLast(res);
      const preview = service.input === "image" ? "[image]" : input.slice(0, 120);
      const resultPreview = String(
        res.result.summary ?? res.result.translation ?? res.result.caption ?? res.result.label ??
          (res.result.keywords as { phrase: string }[] | undefined)?.map((k) => k.phrase).join(", ") ?? "",
      ).slice(0, 160);
      setHistory(saveHistoryEntry(address, { receipt: res.receipt, inputPreview: preview, resultPreview, createdAt: Date.now() }));
      refreshBalances();
      setTimeout(() => {
        syncChain();
        syncNetwork();
      }, 1500);
    } catch (e) {
      const msg = (e as Error).message || String(e);
      setError(
        /insufficient|debit an account|no record of a prior credit/i.test(msg)
          ? `Not enough ${asset} in this wallet on ${CLUSTER}. Fund it from the faucet links above. (${msg})`
          : msg,
      );
      setStep(null);
    } finally {
      setBusy(false);
    }
  };

  const chainSet = new Set((chainCalls ?? []).map((c) => c.signature));
  const chainOnly = (chainCalls ?? []).filter((c) => !history.some((h) => h.receipt.signature === c.signature));
  const stepIdx = step ? STEP_LABELS.findIndex((s) => s.id === step) : -1;
  const price = formatAmount(priceFor(service, asset), asset);

  return (
    <div className="page">
      <header className="top">
        <div className="brand">
          <span className="logo">◎</span>
          <span>SolPay</span>
          <span className="badge" data-testid="cluster">Solana {CLUSTER}</span>
        </div>
        <WalletMultiButton />
      </header>

      <section className="hero">
        <h1>
          Pay per call, <span className="grad">not per month.</span>
        </h1>
        <p>
          AI services priced in cents. Every call is an x402-style <code>402 Payment Required</code> → on-chain Solana payment →
          verified result, with a public receipt you can open in Solana Explorer.
        </p>
      </section>

      {wallet.publicKey ? (
        <section className="walletbar" data-testid="walletbar">
          <div>
            <div className="muted">Wallet</div>
            <a href={explorerAddressUrl(address)} target="_blank" rel="noreferrer" data-testid="wallet-address" title={address}>
              {short(address, 6)}
            </a>
            <button className="link" onClick={() => navigator.clipboard?.writeText(address)}>copy</button>
          </div>
          <div>
            <div className="muted">SOL</div>
            <b data-testid="sol-balance">{sol === null ? "…" : sol.toFixed(4)}</b>
          </div>
          <div>
            <div className="muted">USDC</div>
            <b data-testid="usdc-balance">{usdc === null ? "0" : usdc.toFixed(2)}</b>
          </div>
          <div className="faucets">
            <button className="ghost" onClick={requestSol} data-testid="airdrop">Airdrop 1 SOL</button>
            {CLUSTER === "devnet" && (
              <>
                <a className="ghost" href="https://faucet.solana.com" target="_blank" rel="noreferrer">SOL faucet ↗</a>
                {USDC_MINT.toBase58() === DEVNET_USDC_MINT && (
                  <a className="ghost" href="https://faucet.circle.com" target="_blank" rel="noreferrer">USDC faucet ↗</a>
                )}
              </>
            )}
            <button className="ghost" onClick={refreshBalances} data-testid="refresh-balances" title="Refresh balances">↻</button>
          </div>
          {faucetMsg && <div className="note full" data-testid="faucet-msg">{faucetMsg}</div>}
        </section>
      ) : (
        <section className="walletbar empty">
          Connect Phantom / Solflare (set to <b>devnet</b>) — or pick <b>SolPay Demo Wallet</b> in the wallet menu for a free in-browser
          burner wallet.
        </section>
      )}

      <section className="grid">
        <div className="catalogue" data-testid="catalogue">
          <h2>Service catalogue</h2>
          {SERVICES.map((s) => (
            <button
              key={s.id}
              className={`card ${s.id === service.id ? "active" : ""}`}
              onClick={() => pick(s)}
              data-testid={`service-${s.id}`}
            >
              <span className="icon">{s.icon}</span>
              <span className="card-body">
                <b>{s.name}</b>
                <span className="muted">{s.tagline}</span>
              </span>
              <span className="price">
                {formatAmount(s.priceUsdc, "USDC")}
                <small>{formatAmount(s.priceLamports, "SOL")}</small>
              </span>
            </button>
          ))}
        </div>

        <div className="runner">
          <h2>
            {service.icon} {service.name}
          </h2>
          <p className="muted">{service.description}</p>
          <p className="engine">Engine: {service.engine}</p>

          {service.input === "text" ? (
            <textarea value={text} onChange={(e) => setText(e.target.value)} rows={7} data-testid="input-text" />
          ) : (
            <div className="imagebox">
              {/* eslint-disable-next-line @next/next/no-img-element */}
          {image && <img src={image.previewUrl} alt="input preview" />}
              <div className="row">
                {(["landscape", "sunset", "night"] as SampleKind[]).map((k) => (
                  <button key={k} className="ghost" onClick={() => setImage(sampleImage(k))} data-testid={`sample-${k}`}>
                    Sample: {k}
                  </button>
                ))}
                <label className="ghost upload">
                  Upload…
                  <input
                    type="file"
                    accept="image/*"
                    onChange={async (e) => {
                      const f = e.target.files?.[0];
                      if (f) setImage(await fileToThumbnail(f));
                    }}
                  />
                </label>
              </div>
            </div>
          )}

          <div className="row options">
            {service.id === "translate" && (
              <label>
                Target
                <select value={target} onChange={(e) => setTarget(e.target.value as Lang)} data-testid="target-lang">
                  {Object.entries(LANGS).map(([k, v]) => (
                    <option key={k} value={k}>{v}</option>
                  ))}
                </select>
              </label>
            )}
            {service.id === "summarize" && (
              <label>
                Sentences
                <select value={sentencesN} onChange={(e) => setSentencesN(Number(e.target.value))}>
                  {[1, 2, 3, 4, 5].map((n) => (
                    <option key={n}>{n}</option>
                  ))}
                </select>
              </label>
            )}
            <div className="toggle" role="radiogroup" aria-label="Pay with">
              {(["SOL", "USDC"] as Asset[]).map((a) => (
                <button key={a} className={asset === a ? "on" : ""} onClick={() => setAsset(a)} data-testid={`asset-${a}`}>
                  {a}
                </button>
              ))}
            </div>
          </div>

          <button className="pay" disabled={busy} onClick={run} data-testid="pay-button">
            {busy ? "Processing…" : wallet.publicKey ? `Pay ${price} & run` : "Connect wallet to pay"}
          </button>

          <ol className="steps" data-testid="steps">
            {STEP_LABELS.map((s, i) => (
              <li key={s.id} className={i < stepIdx || step === "done" ? "done" : i === stepIdx ? "current" : ""}>
                {s.label}
              </li>
            ))}
          </ol>

          {error && <div className="error" data-testid="error">{error}</div>}

          {last && (
            <div className="result" data-testid="result">
              <ResultView serviceId={last.receipt.serviceId} result={last.result} />
              <div className="receipt" data-testid="receipt">
                <h3>On-chain receipt</h3>
                <dl>
                  <dt>Signature</dt>
                  <dd>
                    <a href={last.receipt.explorerUrl} target="_blank" rel="noreferrer" data-testid="receipt-link">
                      {short(last.receipt.signature, 10)} ↗
                    </a>
                  </dd>
                  <dt>Paid</dt>
                  <dd data-testid="receipt-amount">
                    {formatAmount(last.receipt.amount, last.receipt.asset)}
                    {last.rentTopUp !== "0" && (
                      <span className="muted"> (incl. one-time {formatAmount(last.rentTopUp, "SOL")} rent deposit for a new treasury)</span>
                    )}
                  </dd>
                  <dt>Memo</dt>
                  <dd><code data-testid="receipt-memo">{last.receipt.memo}</code></dd>
                  <dt>Payer → Treasury</dt>
                  <dd>
                    {short(last.receipt.payer)} → {short(last.receipt.payTo)}
                  </dd>
                  <dt>Slot</dt>
                  <dd>
                    {last.receipt.slot}
                    {last.receipt.blockTime ? ` · ${new Date(last.receipt.blockTime * 1000).toLocaleString()}` : ""}
                  </dd>
                  <dt>Network</dt>
                  <dd>{last.receipt.network}</dd>
                </dl>
              </div>
            </div>
          )}
        </div>
      </section>

      <section className="history">
        <div className="tabs">
          <button className={tab === "mine" ? "on" : ""} onClick={() => setTab("mine")} data-testid="tab-mine">
            My paid calls ({history.length + chainOnly.length})
          </button>
          <button className={tab === "network" ? "on" : ""} onClick={() => setTab("network")} data-testid="tab-network">
            Network activity
          </button>
          <button className="ghost" onClick={() => (tab === "mine" ? syncChain() : syncNetwork())} data-testid="sync-chain">
            ↻ Sync from chain
          </button>
        </div>
        {tab === "mine" ? (
          !wallet.publicKey ? (
            <p className="muted">Connect a wallet to see your paid calls.</p>
          ) : history.length + chainOnly.length === 0 ? (
            <p className="muted">No paid calls yet.</p>
          ) : (
            <table data-testid="history-table">
              <thead>
                <tr>
                  <th>When</th>
                  <th>Service</th>
                  <th>Paid</th>
                  <th>Result</th>
                  <th>On-chain</th>
                </tr>
              </thead>
              <tbody>
                {history.map((h) => (
                  <tr key={h.receipt.signature}>
                    <td>{new Date(h.createdAt).toLocaleString()}</td>
                    <td>{h.receipt.serviceId}</td>
                    <td>{formatAmount(h.receipt.amount, h.receipt.asset)}</td>
                    <td className="preview">{h.resultPreview}</td>
                    <td>
                      <a href={h.receipt.explorerUrl} target="_blank" rel="noreferrer">
                        {chainCalls === null ? "…" : chainSet.has(h.receipt.signature) ? "✓ memo found" : "pending"} ↗
                      </a>
                    </td>
                  </tr>
                ))}
                {chainOnly.map((c) => (
                  <tr key={c.signature}>
                    <td>{c.blockTime ? new Date(c.blockTime * 1000).toLocaleString() : `slot ${c.slot}`}</td>
                    <td>{c.serviceId}</td>
                    <td className="muted">—</td>
                    <td className="muted">Recovered from chain (memo {c.nonce.slice(0, 6)}…)</td>
                    <td>
                      <a href={explorerTxUrl(c.signature)} target="_blank" rel="noreferrer">✓ on-chain ↗</a>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )
        ) : (
          <div>
            <p className="muted">
              Treasury{" "}
              <a href={explorerAddressUrl(TREASURY.toBase58())} target="_blank" rel="noreferrer">
                {short(TREASURY.toBase58(), 6)}
              </a>{" "}
              · balance {treasurySol === null ? "…" : `${treasurySol.toFixed(5)} SOL`} · every SolPay payment to it, read live from{" "}
              {CLUSTER}.
            </p>
            {network && network.length > 0 ? (
              <table data-testid="network-table">
                <thead>
                  <tr>
                    <th>When</th>
                    <th>Service</th>
                    <th>Tx</th>
                  </tr>
                </thead>
                <tbody>
                  {network.map((c) => (
                    <tr key={c.signature}>
                      <td>{c.blockTime ? new Date(c.blockTime * 1000).toLocaleString() : `slot ${c.slot}`}</td>
                      <td>{c.serviceId}</td>
                      <td>
                        <a href={explorerTxUrl(c.signature)} target="_blank" rel="noreferrer">{short(c.signature, 8)} ↗</a>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <p className="muted">{network === null ? "Loading…" : "No payments to the treasury yet."}</p>
            )}
          </div>
        )}
      </section>

      <section className="how">
        <h2>How it works</h2>
        <ol>
          <li>
            The app calls the service gateway <b>without paying</b>. The gateway answers <code>402 Payment Required</code> with Solana
            payment requirements: price, asset (SOL or devnet USDC), treasury and a one-time memo
            <code>solpay:v1:&lt;service&gt;:&lt;inputHash&gt;:&lt;nonce&gt;</code>.
          </li>
          <li>Your wallet signs one transaction: a SOL transfer or USDC <code>TransferChecked</code> to the treasury + an SPL Memo.</li>
          <li>
            The app retries with an <code>X-PAYMENT</code> header carrying the signature. The gateway fetches the transaction from
            Solana and checks the amount, recipient, memo and that the nonce was never used before.
          </li>
          <li>Only then does the AI run. The response carries an <code>X-PAYMENT-RESPONSE</code> receipt; history is rebuilt from memos on-chain.</li>
        </ol>
        <p className="muted">
          Gateway mode: {GATEWAY_URL ? `remote HTTP gateway at ${GATEWAY_URL}` : "in-browser gateway (static demo build)"} · RPC {RPC_URL}
        </p>
      </section>

      <footer>
        MIT licensed ·{" "}
        <a href="https://github.com/ZQ051031/dev3pack-global-hackathon-2026" target="_blank" rel="noreferrer">
          source on GitHub
        </a>{" "}
        · Solana devnet only — no real funds.
      </footer>
    </div>
  );
}

export default function App() {
  return (
    <Providers>
      <Shell />
    </Providers>
  );
}
