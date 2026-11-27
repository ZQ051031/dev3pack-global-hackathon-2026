import type { ServiceId } from "../services";
import { caption, type ImageInput } from "./caption";
import { keywords } from "./keywords";
import { sentiment } from "./sentiment";
import { summarize } from "./summarize";
import { translate, type Lang, LANGS } from "./translate";

export interface ServiceRequestBody {
  input: string;
  options?: { target?: Lang; sentences?: number };
}

export function canonicalInput(body: ServiceRequestBody): string {
  return JSON.stringify({ input: body.input, options: body.options ?? {} });
}

export async function runService(id: ServiceId, body: ServiceRequestBody): Promise<Record<string, unknown>> {
  const text = body.input ?? "";
  switch (id) {
    case "summarize":
      return { ...summarize(text, Math.min(Math.max(body.options?.sentences ?? 3, 1), 10)) };
    case "translate": {
      const target = body.options?.target && body.options.target in LANGS ? body.options.target : "es";
      return { ...(await translate(text, target)) };
    }
    case "sentiment":
      return { ...sentiment(text) };
    case "keywords":
      return { ...keywords(text) };
    case "caption":
      return { ...caption(JSON.parse(text) as ImageInput) };
  }
}

export function validateInput(id: ServiceId, body: ServiceRequestBody): string | null {
  if (typeof body?.input !== "string" || body.input.trim().length === 0) return "Input is empty";
  if (id === "caption") {
    try {
      const img = JSON.parse(body.input) as ImageInput;
      if (!img.px || !img.tw || !img.th) return "Image thumbnail missing";
    } catch {
      return "Image input must be a thumbnail JSON";
    }
  } else if (body.input.length > 20_000) return "Input is too long (max 20,000 characters)";
  return null;
}
