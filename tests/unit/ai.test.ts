import { describe, expect, it } from "vitest";
import { summarize } from "../../lib/ai/summarize";
import { sentiment } from "../../lib/ai/sentiment";
import { keywords } from "../../lib/ai/keywords";
import { glossaryTranslate, translate } from "../../lib/ai/translate";
import { caption } from "../../lib/ai/caption";
import { runService, validateInput } from "../../lib/ai";

const ARTICLE = `Solana is a high-performance blockchain. Transactions on Solana settle in under a second and cost a fraction of a cent.
This makes Solana suitable for micropayments. Developers can charge per API call instead of monthly subscriptions.
The weather was nice yesterday. Micropayments on Solana let AI services charge only for what users actually use.`;

function thumb(fn: (x: number, y: number) => [number, number, number], tw = 16, th = 12) {
  const bytes: number[] = [];
  for (let y = 0; y < th; y++) for (let x = 0; x < tw; x++) bytes.push(...fn(x, y));
  return { width: 1600, height: 1200, tw, th, px: btoa(String.fromCharCode(...bytes)) };
}

describe("local AI services", () => {
  it("summarises to the most central sentences in original order", () => {
    const r = summarize(ARTICLE, 2);
    expect(r.sentences).toHaveLength(2);
    expect(r.summary).toContain("Solana");
    expect(r.summary).not.toContain("weather");
    expect(r.originalSentences).toBe(6);
  });

  it("scores sentiment with negation", () => {
    expect(sentiment("I love this app, it is fast and really easy!").label).toBe("positive");
    expect(sentiment("This is terrible, slow and buggy.").label).toBe("negative");
    expect(sentiment("This is not good.").label).toBe("negative");
    expect(sentiment("The table is wooden.").label).toBe("neutral");
  });

  it("extracts keyphrases", () => {
    const r = keywords(ARTICLE);
    expect(r.keywords.length).toBeGreaterThan(3);
    expect(r.keywords.map((k) => k.phrase).join(" ")).toMatch(/micropayments|solana/);
  });

  it("translates with the glossary fallback", async () => {
    expect(glossaryTranslate("Hello friends, thank you", "es").translation).toBe("Hola amigos, gracias");
    const failing = (async () => {
      throw new Error("offline");
    }) as unknown as typeof fetch;
    const r = await translate("Good morning world", "fr", { fetchImpl: failing });
    expect(r.engine).toBe("glossary");
    expect(r.translation).toBe("bonjour monde");
  });

  it("uses the free API result when available", async () => {
    const ok = (async () =>
      new Response(JSON.stringify({ responseStatus: 200, responseData: { translatedText: "Hola mundo" } }))) as unknown as typeof fetch;
    expect(await translate("Hello world", "es", { fetchImpl: ok })).toEqual({ translation: "Hola mundo", target: "es", engine: "mymemory" });
  });

  it("captions a landscape thumbnail", () => {
    const r = caption(thumb((_x, y) => (y < 5 ? [130, 190, 235] : [60, 160, 60])));
    expect(r.orientation).toBe("landscape");
    expect(r.tags).toEqual(expect.arrayContaining(["sky", "vegetation"]));
    expect(r.caption).toMatch(/outdoor landscape/);
  });

  it("captions a dark image", () => {
    const r = caption(thumb(() => [15, 15, 25]));
    expect(r.tags).toContain("night / low light");
    expect(r.caption).toMatch(/^A dark/);
  });

  it("dispatches and validates through runService", async () => {
    expect(validateInput("summarize", { input: "" })).toBeTruthy();
    expect(validateInput("caption", { input: "not json" })).toBeTruthy();
    const r = await runService("sentiment", { input: "great!" });
    expect(r.label).toBe("positive");
  });
});
