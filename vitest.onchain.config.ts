import { defineConfig } from "vitest/config";
import path from "node:path";

export default defineConfig({
  resolve: { alias: { "@": path.resolve(__dirname) } },
  test: { include: ["tests/onchain/**/*.test.ts"], environment: "node", testTimeout: 120_000, hookTimeout: 120_000 },
});
