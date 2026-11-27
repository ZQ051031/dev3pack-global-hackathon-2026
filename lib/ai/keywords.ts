import { STOPWORDS } from "./text";

export interface KeywordResult {
  keywords: { phrase: string; score: number }[];
}

/** RAKE (Rapid Automatic Keyword Extraction). */
export function keywords(text: string, top = 8): KeywordResult {
  const phrases: string[][] = [];
  let current: string[] = [];
  const punctBreaks = text.toLowerCase().split(/[.,;:!?()\[\]{}"\n]+/);
  for (const chunk of punctBreaks) {
    current = [];
    for (const raw of chunk.split(/[^a-z0-9'’-]+/)) {
      const w = raw.replace(/^[-']+|[-']+$/g, "");
      if (!w || STOPWORDS.has(w) || /^\d+$/.test(w) || w.length < 2) {
        if (current.length) phrases.push(current);
        current = [];
      } else current.push(w);
    }
    if (current.length) phrases.push(current);
  }

  const freq = new Map<string, number>();
  const degree = new Map<string, number>();
  for (const p of phrases) {
    for (const w of p) {
      freq.set(w, (freq.get(w) ?? 0) + 1);
      degree.set(w, (degree.get(w) ?? 0) + p.length - 1);
    }
  }
  const wordScore = (w: string) => ((degree.get(w) ?? 0) + (freq.get(w) ?? 0)) / (freq.get(w) ?? 1);

  const scores = new Map<string, number>();
  for (const p of phrases) {
    if (p.length > 4) continue;
    const phrase = p.join(" ");
    const s = p.reduce((acc, w) => acc + wordScore(w), 0);
    scores.set(phrase, Math.max(scores.get(phrase) ?? 0, s) + (scores.has(phrase) ? 0.5 : 0));
  }
  const kws = [...scores.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, top)
    .map(([phrase, score]) => ({ phrase, score: +score.toFixed(2) }));
  return { keywords: kws };
}
