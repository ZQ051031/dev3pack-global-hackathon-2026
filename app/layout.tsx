import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "SolPay — pay-per-call AI services on Solana",
  description: "Pay a few cents in USDC or SOL per AI call with x402-style micropayments on Solana devnet. Every call has an on-chain receipt.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
