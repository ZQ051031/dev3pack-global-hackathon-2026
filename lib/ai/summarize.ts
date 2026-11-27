import { sentences, STOPWORDS, words } from "./text";

export interface SummaryResult {
  summary: string;
  sentences: string[];
  originalSentences: number;
  compression: number;
}

export function summarize(text: string, maxSentences = 3): SummaryResult {
  const all = sentences(text);
  if (all.length <= maxSentences) {
    return { summary: all.join(" "), sentences: all, originalSentences: all.length, compression: 1 };
  }
  const freq = new Map<string, number>();
  for (const w of words(text)) if (!STOPWORDS.has(w) && w.length > 2) freq.set(w, (freq.get(w) ?? 0) + 1);
  const maxF = Math.max(1, ...freq.values());

  const scored = all.map((s, i) => {
    const ws = words(s).filter((w) => !STOPWORDS.has(w) && w.length > 2);
    const base = ws.reduce((acc, w) => acc + (freq.get(w) ?? 0) / maxF, 0) / Math.sqrt(Math.max(ws.length, 1));
    const position = i === 0 ? 0.35 : i === all.length - 1 ? 0.1 : 0;
    return { i, s, score: base + position };
  });

  const picked = [...scored]
    .sort((a, b) => b.score - a.score || a.i - b.i)
    .slice(0, maxSentences)
    .sort((a, b) => a.i - b.i)
    .map((x) => x.s);

  const summary = picked.join(" ");
  return {
    summary,
    sentences: picked,
    originalSentences: all.length,
    compression: +(summary.length / Math.max(text.trim().length, 1)).toFixed(2),
  };
}
