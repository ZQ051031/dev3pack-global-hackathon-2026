"use client";
import dynamic from "next/dynamic";

const App = dynamic(() => import("@/components/App"), {
  ssr: false,
  loading: () => <div className="loading">Loading SolPay…</div>,
});

export default function Page() {
  return <App />;
}
