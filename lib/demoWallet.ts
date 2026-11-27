import {
  BaseSignerWalletAdapter,
  isVersionedTransaction,
  WalletNotConnectedError,
  WalletReadyState,
  type TransactionOrVersionedTransaction,
  type WalletName,
} from "@solana/wallet-adapter-base";
import { Keypair, type PublicKey, type TransactionVersion } from "@solana/web3.js";
import bs58 from "bs58";

export const DemoWalletName = "SolPay Demo Wallet" as WalletName<"SolPay Demo Wallet">;
const STORAGE_KEY = "solpay.demoWallet.v1";

const ICON =
  "data:image/svg+xml;base64," +
  (typeof btoa === "function"
    ? btoa(
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="14" fill="#14F195"/><path d="M18 22h28l-6 6H12zm6 10h28l-6 6H18zm-6 10h28l-6 6H12z" fill="#0b0b14"/></svg>',
      )
    : "");

/**
 * Throwaway burner wallet for judges without a browser wallet. The secret key is generated in the
 * user's browser and kept in localStorage. DEVNET/LOCALNET ONLY — never put real funds in it.
 */
export class DemoWalletAdapter extends BaseSignerWalletAdapter<typeof DemoWalletName> {
  name = DemoWalletName;
  url = "https://github.com/ZQ051031/dev3pack-global-hackathon-2026#demo-wallet";
  icon = ICON;
  supportedTransactionVersions: ReadonlySet<TransactionVersion> = new Set(["legacy", 0] as TransactionVersion[]);
  private _keypair: Keypair | null = null;

  get connecting() {
    return false;
  }
  get publicKey(): PublicKey | null {
    return this._keypair?.publicKey ?? null;
  }
  get readyState() {
    return typeof window === "undefined" ? WalletReadyState.Unsupported : WalletReadyState.Loadable;
  }

  async connect(): Promise<void> {
    const saved = window.localStorage.getItem(STORAGE_KEY);
    this._keypair = saved ? Keypair.fromSecretKey(bs58.decode(saved)) : Keypair.generate();
    if (!saved) window.localStorage.setItem(STORAGE_KEY, bs58.encode(this._keypair.secretKey));
    this.emit("connect", this._keypair.publicKey);
  }

  async disconnect(): Promise<void> {
    this._keypair = null;
    this.emit("disconnect");
  }

  async signTransaction<T extends TransactionOrVersionedTransaction<this["supportedTransactionVersions"]>>(tx: T): Promise<T> {
    const kp = this._keypair;
    if (!kp) throw new WalletNotConnectedError();
    if (isVersionedTransaction(tx)) tx.sign([kp]);
    else tx.partialSign(kp);
    return tx;
  }
}

export function forgetDemoWallet() {
  window.localStorage.removeItem(STORAGE_KEY);
}
