import Anthropic from "@anthropic-ai/sdk";
import { analyzePhoto } from "@/lib/analyze-stub";
import { defaultLocale, isLocale } from "@/lib/i18n";
import { NoEstimate, canRecognise, isMediaType, recognise } from "@/lib/recognise";

// Reading a photo takes several seconds; the default limit on some hosts is shorter.
export const maxDuration = 60;

const MAX_BYTES = 5 * 1024 * 1024;

export async function POST(request: Request) {
  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return Response.json({ error: "Expected multipart form data." }, { status: 400 });
  }
  const image = form.get("image");
  if (!(image instanceof Blob) || image.size === 0) {
    return Response.json({ error: "Attach a photo in the “image” field." }, { status: 400 });
  }
  if (!image.type.startsWith("image/")) {
    return Response.json({ error: "That file is not an image." }, { status: 415 });
  }
  if (image.size > MAX_BYTES) {
    return Response.json({ error: "Photo is larger than 5 MB." }, { status: 413 });
  }
  const lang = form.get("lang");
  const locale = typeof lang === "string" && isLocale(lang) ? lang : defaultLocale;
  // Without a key (local development, previews) the app serves sample plates and says so in the UI.
  if (!canRecognise()) return Response.json(await analyzePhoto(image, locale));
  if (!isMediaType(image.type)) {
    return Response.json({ error: "Use a JPEG, PNG, WebP or GIF photo." }, { status: 415 });
  }
  try {
    return Response.json(await recognise(image, image.type, locale));
  } catch (error) {
    if (error instanceof NoEstimate) {
      return Response.json({ error: "No estimate for this photo." }, { status: 422 });
    }
    if (error instanceof Anthropic.RateLimitError) {
      return Response.json({ error: "Too many requests. Try again shortly." }, { status: 429 });
    }
    if (error instanceof Anthropic.AuthenticationError || error instanceof Anthropic.PermissionDeniedError) {
      console.error("Recognition is misconfigured:", error.message);
      return Response.json({ error: "Recognition is not set up correctly." }, { status: 503 });
    }
    if (error instanceof Anthropic.APIError) {
      console.error("Recognition failed:", error.status, error.message);
      return Response.json({ error: "Recognition is unavailable right now." }, { status: 502 });
    }
    throw error;
  }
}
