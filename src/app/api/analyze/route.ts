import { analyzePhoto } from "@/lib/analyze-stub";
import { defaultLocale, isLocale } from "@/lib/i18n";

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
  return Response.json(await analyzePhoto(image, locale));
}
