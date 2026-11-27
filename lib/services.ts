export type ServiceId = "summarize" | "translate" | "sentiment" | "keywords" | "caption";
export type Asset = "SOL" | "USDC";

export interface Service {
  id: ServiceId;
  name: string;
  tagline: string;
  description: string;
  input: "text" | "image";
  /** Price in USDC base units (6 decimals). 10_000 = $0.01 */
  priceUsdc: number;
  /** Price in lamports. 100_000 = 0.0001 SOL */
  priceLamports: number;
  engine: string;
  icon: string;
}

export const SERVICES: Service[] = [
  {
    id: "summarize",
    name: "Summarise",
    tagline: "Condense long text into its key sentences",
    description: "Extractive summariser: scores sentences by term frequency and position and returns the top ones in order.",
    input: "text",
    priceUsdc: 20_000,
    priceLamports: 100_000,
    engine: "Local extractive model (frequency + position scoring)",
    icon: "Σ",
  },
  {
    id: "translate",
    name: "Translate",
    tagline: "English → Spanish / French / German",
    description: "Uses the free, keyless MyMemory translation API; falls back to an on-device glossary when offline.",
    input: "text",
    priceUsdc: 30_000,
    priceLamports: 150_000,
    engine: "MyMemory free tier → local glossary fallback",
    icon: "⇄",
  },
  {
    id: "sentiment",
    name: "Sentiment",
    tagline: "Is this text positive, negative or neutral?",
    description: "Lexicon-based sentiment scoring with negation and intensifier handling.",
    input: "text",
    priceUsdc: 10_000,
    priceLamports: 50_000,
    engine: "Local lexicon model",
    icon: "☺",
  },
  {
    id: "keywords",
    name: "Keywords",
    tagline: "Extract the key phrases from any text",
    description: "RAKE-style keyphrase extraction: splits on stopwords and ranks candidate phrases by word degree/frequency.",
    input: "text",
    priceUsdc: 10_000,
    priceLamports: 50_000,
    engine: "Local RAKE keyphrase model",
    icon: "#",
  },
  {
    id: "caption",
    name: "Image caption",
    tagline: "Describe an image's scene, colours and mood",
    description: "On-device vision heuristics over a 32×32 thumbnail: colour palette, brightness, contrast, layout and scene cues.",
    input: "image",
    priceUsdc: 50_000,
    priceLamports: 250_000,
    engine: "Local colour/scene heuristics",
    icon: "◐",
  },
];

export function getService(id: string): Service | undefined {
  return SERVICES.find((s) => s.id === id);
}

export function priceFor(service: Service, asset: Asset): bigint {
  return BigInt(asset === "SOL" ? service.priceLamports : service.priceUsdc);
}

export function formatAmount(amount: bigint | number | string, asset: Asset): string {
  const v = Number(amount) / (asset === "SOL" ? 1e9 : 1e6);
  const digits = asset === "SOL" ? 6 : 2;
  return `${v.toFixed(digits).replace(/(\.\d*?[1-9])0+$/, "$1")} ${asset}`;
}
