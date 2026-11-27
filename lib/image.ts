import type { ImageInput } from "./ai/caption";

const MAX = 32;

function toThumb(source: CanvasImageSource, width: number, height: number): ImageInput {
  const scale = MAX / Math.max(width, height);
  const tw = Math.max(1, Math.round(width * scale));
  const th = Math.max(1, Math.round(height * scale));
  const canvas = document.createElement("canvas");
  canvas.width = tw;
  canvas.height = th;
  const ctx = canvas.getContext("2d")!;
  ctx.drawImage(source, 0, 0, tw, th);
  const rgba = ctx.getImageData(0, 0, tw, th).data;
  let bin = "";
  for (let i = 0; i < rgba.length; i += 4) bin += String.fromCharCode(rgba[i], rgba[i + 1], rgba[i + 2]);
  return { width, height, tw, th, px: btoa(bin) };
}

export async function fileToThumbnail(file: File): Promise<{ input: ImageInput; previewUrl: string }> {
  const previewUrl = URL.createObjectURL(file);
  const img = new Image();
  img.src = previewUrl;
  await img.decode();
  return { input: toThumb(img, img.naturalWidth, img.naturalHeight), previewUrl };
}

export type SampleKind = "landscape" | "sunset" | "night";

/** Procedurally drawn sample images so the caption demo works without uploading anything. */
export function sampleImage(kind: SampleKind): { input: ImageInput; previewUrl: string } {
  const w = 480;
  const h = 320;
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const ctx = c.getContext("2d")!;
  if (kind === "landscape") {
    const sky = ctx.createLinearGradient(0, 0, 0, h * 0.55);
    sky.addColorStop(0, "#6fb3ec");
    sky.addColorStop(1, "#b9ddf5");
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = "#ffffff";
    [[90, 60], [300, 45], [380, 80]].forEach(([x, y]) => {
      ctx.beginPath();
      ctx.ellipse(x, y, 45, 16, 0, 0, Math.PI * 2);
      ctx.fill();
    });
    ctx.fillStyle = "#3e9a45";
    ctx.beginPath();
    ctx.moveTo(0, h * 0.55);
    ctx.quadraticCurveTo(w * 0.3, h * 0.42, w * 0.6, h * 0.56);
    ctx.quadraticCurveTo(w * 0.85, h * 0.62, w, h * 0.5);
    ctx.lineTo(w, h);
    ctx.lineTo(0, h);
    ctx.fill();
    ctx.fillStyle = "#2c7a34";
    ctx.fillRect(0, h * 0.8, w, h * 0.2);
  } else if (kind === "sunset") {
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, "#5a2a6e");
    g.addColorStop(0.45, "#f07a2a");
    g.addColorStop(0.7, "#f6c344");
    g.addColorStop(1, "#7a3a1e");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = "#ffdf6b";
    ctx.beginPath();
    ctx.arc(w / 2, h * 0.62, 50, 0, Math.PI * 2);
    ctx.fill();
  } else {
    ctx.fillStyle = "#0b0f24";
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 14; i++) {
      const bw = 20 + ((i * 37) % 30);
      const bh = 80 + ((i * 53) % 140);
      const x = i * 35;
      ctx.fillStyle = "#151a33";
      ctx.fillRect(x, h - bh, bw, bh);
      ctx.fillStyle = "#f5d76e";
      for (let y = h - bh + 8; y < h - 8; y += 18) if ((x + y) % 3) ctx.fillRect(x + 5, y, 4, 6);
    }
    ctx.fillStyle = "#e8e8f0";
    ctx.beginPath();
    ctx.arc(w * 0.8, 50, 18, 0, Math.PI * 2);
    ctx.fill();
  }
  return { input: toThumb(c, w, h), previewUrl: c.toDataURL("image/png") };
}
