/** Image "captioning" from a small RGB thumbnail using colour and layout heuristics (no ML model). */
export interface ImageInput {
  /** Original image size, used for orientation. */
  width: number;
  height: number;
  /** Thumbnail size */
  tw: number;
  th: number;
  /** base64 of tw*th*3 RGB bytes */
  px: string;
}

export interface CaptionResult {
  caption: string;
  palette: { name: string; share: number; hex: string }[];
  brightness: number;
  contrast: number;
  orientation: "landscape" | "portrait" | "square";
  tags: string[];
}

const NAMED: [string, [number, number, number]][] = [
  ["black", [20, 20, 20]], ["white", [240, 240, 240]], ["grey", [128, 128, 128]], ["red", [200, 40, 40]],
  ["orange", [240, 140, 30]], ["yellow", [235, 215, 50]], ["green", [60, 160, 60]], ["teal", [30, 150, 150]],
  ["blue", [40, 90, 210]], ["sky blue", [130, 190, 235]], ["purple", [130, 60, 170]], ["pink", [235, 130, 180]],
  ["brown", [130, 85, 45]], ["beige", [220, 200, 160]], ["dark green", [25, 75, 35]], ["navy", [20, 30, 80]],
];

function nearest(r: number, g: number, b: number): string {
  let best = NAMED[0][0];
  let bd = Infinity;
  for (const [name, [nr, ng, nb]] of NAMED) {
    const d = 2 * (r - nr) ** 2 + 4 * (g - ng) ** 2 + 3 * (b - nb) ** 2;
    if (d < bd) [bd, best] = [d, name];
  }
  return best;
}

function decode(px: string): Uint8Array {
  const bin = atob(px);
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
}

const hex = (r: number, g: number, b: number) => "#" + [r, g, b].map((v) => Math.round(v).toString(16).padStart(2, "0")).join("");

function regionShare(data: Uint8Array, tw: number, y0: number, y1: number, names: string[]): number {
  let hit = 0;
  let n = 0;
  for (let y = y0; y < y1; y++)
    for (let x = 0; x < tw; x++) {
      const i = (y * tw + x) * 3;
      n++;
      if (names.includes(nearest(data[i], data[i + 1], data[i + 2]))) hit++;
    }
  return n ? hit / n : 0;
}

export function caption(input: ImageInput): CaptionResult {
  const data = decode(input.px);
  const { tw, th } = input;
  const n = tw * th;
  if (data.length < n * 3 || n === 0) throw new Error("Invalid image thumbnail");

  const buckets = new Map<string, { c: number; r: number; g: number; b: number }>();
  let lumSum = 0;
  const lums: number[] = [];
  let satSum = 0;
  for (let i = 0; i < n; i++) {
    const r = data[i * 3], g = data[i * 3 + 1], b = data[i * 3 + 2];
    const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    lums.push(lum);
    lumSum += lum;
    const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
    satSum += mx === 0 ? 0 : (mx - mn) / mx;
    const name = nearest(r, g, b);
    const e = buckets.get(name) ?? { c: 0, r: 0, g: 0, b: 0 };
    e.c++; e.r += r; e.g += g; e.b += b;
    buckets.set(name, e);
  }
  const brightness = lumSum / n / 255;
  const mean = lumSum / n;
  const contrast = Math.sqrt(lums.reduce((a, l) => a + (l - mean) ** 2, 0) / n) / 128;
  const saturation = satSum / n;

  const palette = [...buckets.entries()]
    .map(([name, e]) => ({ name, share: +(e.c / n).toFixed(2), hex: hex(e.r / e.c, e.g / e.c, e.b / e.c) }))
    .sort((a, b) => b.share - a.share)
    .filter((p) => p.share >= 0.05)
    .slice(0, 4);

  const ratio = input.width / Math.max(input.height, 1);
  const orientation = ratio > 1.15 ? "landscape" : ratio < 0.87 ? "portrait" : "square";

  const third = Math.max(1, Math.floor(th / 3));
  const skyTop = regionShare(data, tw, 0, third, ["sky blue", "blue", "white", "grey"]);
  const greenery = regionShare(data, tw, third, th, ["green", "dark green", "teal"]);
  const ground = regionShare(data, tw, th - third, th, ["brown", "beige", "dark green", "green", "grey"]);
  const warm = regionShare(data, tw, 0, th, ["orange", "red", "yellow", "pink"]);
  const water = regionShare(data, tw, th - third, th, ["blue", "teal", "navy", "sky blue"]);

  const tags: string[] = [];
  if (skyTop > 0.5) tags.push("sky");
  if (greenery > 0.3) tags.push("vegetation");
  if (water > 0.45 && skyTop > 0.3) tags.push("water");
  if (warm > 0.35 && brightness < 0.6 && skyTop < 0.3) tags.push("warm light");
  if (brightness < 0.22) tags.push("night / low light");
  if (saturation < 0.12) tags.push("monochrome");
  if (contrast < 0.15) tags.push("flat / minimal");
  if (contrast > 0.55) tags.push("high contrast");

  const tone = brightness > 0.7 ? "bright" : brightness < 0.3 ? "dark" : "balanced";
  const mood = saturation > 0.45 ? "vivid" : saturation < 0.12 ? "muted, almost monochrome" : "softly coloured";
  const colours = palette.slice(0, 2).map((p) => p.name);
  let scene = "";
  if (tags.includes("sky") && tags.includes("water")) scene = "likely a seascape or lake view with open sky";
  else if (tags.includes("sky") && (tags.includes("vegetation") || ground > 0.4)) scene = "likely an outdoor landscape with sky above the ground";
  else if (tags.includes("vegetation")) scene = "likely nature or foliage";
  else if (tags.includes("night / low light")) scene = "likely a night or low-light scene";
  else if (tags.includes("warm light")) scene = "likely warm indoor light or a sunset";
  else if (tags.includes("flat / minimal")) scene = "likely a graphic, document or minimal composition";
  else scene = "likely an indoor scene, object or close-up";

  const caption = `A ${tone}, ${mood} ${orientation} image dominated by ${colours.join(" and ") || "mixed"} tones — ${scene}.`;
  return {
    caption,
    palette,
    brightness: +brightness.toFixed(2),
    contrast: +contrast.toFixed(2),
    orientation,
    tags,
  };
}
