export type Lang = "es" | "fr" | "de";
export const LANGS: Record<Lang, string> = { es: "Spanish", fr: "French", de: "German" };

// Small on-device glossary used when the free API is unreachable. Not a real MT model.
const GLOSSARY: Record<Lang, Record<string, string>> = {
  es: {
    hello: "hola", hi: "hola", goodbye: "adiós", thanks: "gracias", "thank you": "gracias", please: "por favor", yes: "sí", no: "no",
    i: "yo", you: "tú", we: "nosotros", they: "ellos", he: "él", she: "ella", it: "eso", is: "es", are: "son", am: "soy",
    the: "el", a: "un", an: "un", and: "y", or: "o", but: "pero", with: "con", without: "sin", for: "para", to: "a", from: "de",
    of: "de", in: "en", on: "en", this: "esto", that: "eso", my: "mi", your: "tu", our: "nuestro", good: "bueno", bad: "malo",
    new: "nuevo", fast: "rápido", cheap: "barato", world: "mundo", money: "dinero", payment: "pago", pay: "pagar", wallet: "billetera",
    app: "aplicación", service: "servicio", services: "servicios", call: "llamada", every: "cada", each: "cada", today: "hoy",
    love: "amo", like: "gusta", want: "quiero", need: "necesito", can: "puede", build: "construir", fun: "divertido", day: "día",
    time: "tiempo", friend: "amigo", friends: "amigos", where: "dónde", what: "qué", how: "cómo", why: "por qué", "good morning": "buenos días",
    "how are you": "cómo estás", subscription: "suscripción", per: "por", text: "texto", image: "imagen", "artificial intelligence": "inteligencia artificial",
  },
  fr: {
    hello: "bonjour", hi: "salut", goodbye: "au revoir", thanks: "merci", "thank you": "merci", please: "s'il vous plaît", yes: "oui", no: "non",
    i: "je", you: "vous", we: "nous", they: "ils", he: "il", she: "elle", it: "cela", is: "est", are: "sont", am: "suis",
    the: "le", a: "un", an: "un", and: "et", or: "ou", but: "mais", with: "avec", without: "sans", for: "pour", to: "à", from: "de",
    of: "de", in: "dans", on: "sur", this: "ceci", that: "cela", my: "mon", your: "votre", our: "notre", good: "bon", bad: "mauvais",
    new: "nouveau", fast: "rapide", cheap: "bon marché", world: "monde", money: "argent", payment: "paiement", pay: "payer", wallet: "portefeuille",
    app: "application", service: "service", services: "services", call: "appel", every: "chaque", each: "chaque", today: "aujourd'hui",
    love: "aime", like: "aime", want: "veux", need: "besoin", can: "peut", build: "construire", fun: "amusant", day: "jour",
    time: "temps", friend: "ami", friends: "amis", where: "où", what: "quoi", how: "comment", why: "pourquoi", "good morning": "bonjour",
    "how are you": "comment allez-vous", subscription: "abonnement", per: "par", text: "texte", image: "image", "artificial intelligence": "intelligence artificielle",
  },
  de: {
    hello: "hallo", hi: "hallo", goodbye: "auf Wiedersehen", thanks: "danke", "thank you": "danke", please: "bitte", yes: "ja", no: "nein",
    i: "ich", you: "du", we: "wir", they: "sie", he: "er", she: "sie", it: "es", is: "ist", are: "sind", am: "bin",
    the: "die", a: "ein", an: "ein", and: "und", or: "oder", but: "aber", with: "mit", without: "ohne", for: "für", to: "zu", from: "von",
    of: "von", in: "in", on: "auf", this: "dies", that: "das", my: "mein", your: "dein", our: "unser", good: "gut", bad: "schlecht",
    new: "neu", fast: "schnell", cheap: "günstig", world: "Welt", money: "Geld", payment: "Zahlung", pay: "bezahlen", wallet: "Wallet",
    app: "App", service: "Dienst", services: "Dienste", call: "Aufruf", every: "jeder", each: "jeder", today: "heute",
    love: "liebe", like: "mag", want: "will", need: "brauche", can: "kann", build: "bauen", fun: "Spaß", day: "Tag",
    time: "Zeit", friend: "Freund", friends: "Freunde", where: "wo", what: "was", how: "wie", why: "warum", "good morning": "guten Morgen",
    "how are you": "wie geht es dir", subscription: "Abonnement", per: "pro", text: "Text", image: "Bild", "artificial intelligence": "künstliche Intelligenz",
  },
};

export interface TranslateResult {
  translation: string;
  target: Lang;
  engine: "mymemory" | "glossary";
  coverage?: number;
}

export function glossaryTranslate(text: string, target: Lang): TranslateResult {
  const dict = GLOSSARY[target];
  const phrases = Object.keys(dict).filter((k) => k.includes(" ")).sort((a, b) => b.length - a.length);
  let known = 0;
  let total = 0;
  const out = text
    .split(/(\n)/)
    .map((line) => {
      let l = line;
      const placeholders: string[] = [];
      for (const p of phrases) {
        l = l.replace(new RegExp(`\\b${p}\\b`, "gi"), () => {
          placeholders.push(dict[p]);
          return `\u0000${placeholders.length - 1}\u0000`;
        });
      }
      l = l.replace(/[A-Za-z']+/g, (w) => {
        total++;
        const t = dict[w.toLowerCase()];
        if (!t) return w;
        known++;
        return w[0] === w[0].toUpperCase() && w[0] !== w[0].toLowerCase() ? t[0].toUpperCase() + t.slice(1) : t;
      });
      return l.replace(/\u0000(\d+)\u0000/g, (_, i) => {
        known++;
        total++;
        return placeholders[Number(i)];
      });
    })
    .join("");
  return { translation: out, target, engine: "glossary", coverage: total ? +(known / total).toFixed(2) : 0 };
}

/** Free MyMemory API (no key, anonymous quota). Falls back to the glossary on any failure. */
export async function translate(
  text: string,
  target: Lang,
  { fetchImpl = globalThis.fetch, timeoutMs = 6000 }: { fetchImpl?: typeof fetch; timeoutMs?: number } = {},
): Promise<TranslateResult> {
  const trimmed = text.slice(0, 480);
  if (fetchImpl) {
    try {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), timeoutMs);
      const url = `https://api.mymemory.translated.net/get?q=${encodeURIComponent(trimmed)}&langpair=en|${target}`;
      const res = await fetchImpl(url, { signal: ctrl.signal });
      clearTimeout(timer);
      if (res.ok) {
        const data = (await res.json()) as { responseStatus?: number | string; responseData?: { translatedText?: string } };
        const t = data.responseData?.translatedText;
        if (Number(data.responseStatus) === 200 && t && !/MYMEMORY WARNING|INVALID/i.test(t)) {
          return { translation: t, target, engine: "mymemory" };
        }
      }
    } catch {
      /* fall through to glossary */
    }
  }
  return glossaryTranslate(text, target);
}
