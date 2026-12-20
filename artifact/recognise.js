// Real food recognition for the artifact: asks Claude to read the photo, on the viewer's own Claude account.
// Falls back to the sample plates where Claude cannot be used (no viewer, images not allowed, consent declined).
import { clampGrams } from "./lib/nutrition.js";
import { analyzePhoto as samplePlates } from "./lib/analyze-stub.js";

const LANGUAGE = { en: "English", pl: "Polish" };
const MAX_ITEMS = 12;

const prompt = (locale) => `You are the food recogniser of a calorie-counting app. Look at the attached photo of a meal.

List each distinct food or drink you can see. For each one estimate the portion as served, in grams, and give typical nutrition values per 100 g. Count cooking fat, dressings and sauces as their own items when they are visibly present. If the photo shows no food or drink, reply with an empty array.

Reply with only a JSON array, no other text. Each element is an object with exactly these fields:
- "name": short food name in ${LANGUAGE[locale] ?? "English"}, sentence case, at most 40 characters
- "grams": estimated portion in grams (number)
- "kcalPer100g", "proteinPer100g", "carbsPer100g", "fatPer100g": numbers per 100 g
- "confidence": 0 to 1, how sure you are of BOTH what the food is and its portion size; use below 0.6 when either is a guess

Example: [{"name":"Boiled egg","grams":50,"kcalPer100g":155,"proteinPer100g":13,"carbsPer100g":1.1,"fatPer100g":11,"confidence":0.9}]`;

const num = (value, min, max) => {
  const n = Number(value);
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : null;
};

/** Claude's reply is untrusted data: keep only well-formed items and clamp every number to a sane range. */
function clean(value) {
  if (!Array.isArray(value)) throw { code: "invalid_json" };
  return value.slice(0, MAX_ITEMS).flatMap((raw) => {
    const name = typeof raw?.name === "string" ? raw.name.trim().slice(0, 60) : "";
    const grams = num(raw?.grams, 0, 5000);
    const kcal = num(raw?.kcalPer100g, 0, 900);
    if (!name || !grams || kcal === null) return [];
    return [{
      name,
      grams: clampGrams(grams),
      kcalPer100g: kcal,
      proteinPer100g: num(raw.proteinPer100g, 0, 100) ?? 0,
      carbsPer100g: num(raw.carbsPer100g, 0, 100) ?? 0,
      fatPer100g: num(raw.fatPer100g, 0, 100) ?? 0,
      confidence: num(raw.confidence, 0, 1) ?? 0.5,
    }];
  });
}

/** Resolves Claude's sampler if this view can send it images, else null. Never hangs: gives up after 12 s. */
async function imageSampler() {
  const claude = window.claude;
  if (!claude?.use) return null;
  const sample = await Promise.race([claude.use("sample"), new Promise((r) => setTimeout(() => r(null), 12000))]).catch(() => null);
  if (!sample) return null;
  const limits = await sample.limits().catch(() => null);
  return limits?.images ? sample : null;
}

// Codes that mean "Claude is not usable in this view": show sample data instead of an error.
const UNAVAILABLE = new Set(["not_granted", "sampling_disabled", "not_declared", "capability_disabled", "capability_removed", "images_unavailable"]);

/**
 * @returns {{source: "model" | "stub", items: object[]}}
 * @throws {{reason: "cancelled" | "limit" | "signin" | "photo" | "generic"}}
 */
export async function recognise(photo, locale, signal) {
  const sample = await imageSampler();
  if (signal.aborted) throw { reason: "cancelled" };
  if (!sample) return samplePlates(photo, locale);
  try {
    const value = await sample.json(prompt(locale), { images: [photo], signal });
    return { source: "model", items: clean(value) };
  } catch (error) {
    const code = error?.code;
    if (UNAVAILABLE.has(code)) return samplePlates(photo, locale);
    throw {
      reason:
        code === "cancelled" ? "cancelled"
        : code === "rate_limited" ? "limit"
        : code === "session_expired" ? "signin"
        : code === "image_rejected" || code === "refused" ? "photo"
        : "generic",
    };
  }
}
