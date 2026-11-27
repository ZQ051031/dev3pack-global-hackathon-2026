import type { KVStore } from "./gateway";

export class LocalStorageStore implements KVStore {
  constructor(private prefix = "solpay.gateway.") {}
  get(k: string) {
    return window.localStorage.getItem(this.prefix + k);
  }
  set(k: string, v: string) {
    window.localStorage.setItem(this.prefix + k, v);
  }
}
