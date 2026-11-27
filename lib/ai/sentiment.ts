import { words } from "./text";

const LEXICON: Record<string, number> = {
  good: 3, great: 3, excellent: 4, amazing: 4, awesome: 4, fantastic: 4, love: 3, loved: 3, like: 2, liked: 2, enjoy: 2,
  enjoyed: 2, happy: 3, glad: 2, nice: 2, wonderful: 4, best: 3, better: 2, fast: 2, easy: 2, cheap: 1, helpful: 2, useful: 2,
  brilliant: 4, perfect: 4, impressive: 3, smooth: 2, reliable: 2, recommend: 2, win: 3, winning: 3, success: 3, successful: 3,
  beautiful: 3, fun: 3, cool: 2, clean: 2, secure: 2, safe: 2, thanks: 2, thank: 2, delighted: 4, pleased: 3, exciting: 3,
  excited: 3, innovative: 3, powerful: 2, intuitive: 2, affordable: 2, fair: 1, solid: 2, works: 1, working: 1,
  bad: -3, terrible: -4, awful: -4, horrible: -4, hate: -4, hated: -4, dislike: -2, slow: -2, expensive: -2, broken: -3,
  bug: -2, bugs: -2, buggy: -3, crash: -3, crashed: -3, crashes: -3, fail: -3, failed: -3, failure: -3, poor: -2, worst: -4,
  worse: -3, sad: -2, angry: -3, annoying: -2, annoyed: -2, confusing: -2, confused: -2, difficult: -1, hard: -1, scam: -4,
  fraud: -4, problem: -2, problems: -2, issue: -1, issues: -1, error: -2, errors: -2, wrong: -2, useless: -3, disappointed: -3,
  disappointing: -3, frustrating: -3, frustrated: -3, ugly: -3, lost: -2, lose: -2, risky: -2, unsafe: -3, unreliable: -3,
  waste: -3, overpriced: -3, lag: -2, laggy: -2, pain: -2,
};
const NEGATORS = new Set(["not", "no", "never", "isn't", "wasn't", "don't", "doesn't", "didn't", "can't", "won't", "hardly", "without"]);
const INTENSIFIERS: Record<string, number> = { very: 1.5, really: 1.4, extremely: 1.8, super: 1.5, so: 1.3, incredibly: 1.8, quite: 1.2, totally: 1.5 };

export interface SentimentResult {
  label: "positive" | "negative" | "neutral";
  score: number;
  comparative: number;
  positive: string[];
  negative: string[];
}

export function sentiment(text: string): SentimentResult {
  const ws = words(text);
  let score = 0;
  const positive: string[] = [];
  const negative: string[] = [];
  ws.forEach((w, i) => {
    let v = LEXICON[w];
    if (v === undefined) return;
    const window = ws.slice(Math.max(0, i - 3), i);
    if (window.some((p) => NEGATORS.has(p))) v = -v * 0.8;
    const prev = ws[i - 1];
    if (prev && INTENSIFIERS[prev]) v *= INTENSIFIERS[prev];
    score += v;
    (v > 0 ? positive : negative).push(w);
  });
  const exclaim = Math.min((text.match(/!/g) ?? []).length, 3) * 0.3;
  if (score !== 0) score += Math.sign(score) * exclaim;
  const comparative = ws.length ? score / ws.length : 0;
  const label = score > 0.5 ? "positive" : score < -0.5 ? "negative" : "neutral";
  return { label, score: +score.toFixed(2), comparative: +comparative.toFixed(3), positive, negative };
}
