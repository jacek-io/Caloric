import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { z } from "zod";
import type { Locale } from "./i18n";
import { clampGrams } from "./nutrition";
import type { AnalyzeResponse } from "./types";

/** Real food recognition: Claude reads the photo. Runs only on the server, where the API key lives. */

// Set CALORIC_MODEL to trade accuracy for cost without a code change.
const MODEL = process.env.CALORIC_MODEL || "claude-opus-5-6";
const LANGUAGE: Record<Locale, string> = { en: "English", pl: "Polish" };
const MAX_ITEMS = 12;
const MEDIA_TYPES = ["image/jpeg", "image/png", "image/webp", "image/gif"] as const;
type MediaType = (typeof MEDIA_TYPES)[number];

const Estimate = z.object({
  items: z.array(
    z.object({
      name: z.string(),
      grams: z.number(),
      kcalPer100g: z.number(),
      proteinPer100g: z.number(),
      carbsPer100g: z.number(),
      fatPer100g: z.number(),
      confidence: z.number(),
    }),
  ),
});

const prompt = (locale: Locale) => `You are the food recogniser of a calorie-counting app. Look at the attached photo of a meal.

List each distinct food or drink you can see. For each one estimate the portion as served, in grams, and give typical nutrition values per 100 g. Count cooking fat, dressings and sauces as their own items when they are visibly present. If the photo shows no food or drink, return an empty list.

For each item:
- name: short food name in ${LANGUAGE[locale]}, sentence case, at most 40 characters
- grams: estimated portion in grams
- kcalPer100g, proteinPer100g, carbsPer100g, fatPer100g: values per 100 g
- confidence: 0 to 1, how sure you are of BOTH what the food is and its portion size; use below 0.6 when either is a guess`;

export const isMediaType = (type: string): type is MediaType => (MEDIA_TYPES as readonly string[]).includes(type);

/** True when the server has a key to call Claude with; without one the app serves sample plates. */
export const canRecognise = () => Boolean(process.env.ANTHROPIC_API_KEY);

export class NoEstimate extends Error {}

const between = (value: number, min: number, max: number) => (Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : min);
const round1 = (value: number) => Math.round(value * 10) / 10;

export async function recognise(image: Blob, mediaType: MediaType, locale: Locale): Promise<AnalyzeResponse> {
  const client = new Anthropic();
  const data = Buffer.from(await image.arrayBuffer()).toString("base64");
  const response = await client.messages.parse({
    model: MODEL,
    max_tokens: 16000,
    // Thinking is always on for this model; low effort keeps the wait short for a person holding a phone.
    output_config: { effort: "low", format: zodOutputFormat(Estimate) },
    messages: [
      {
        role: "user",
        content: [
          { type: "image", source: { type: "base64", media_type: mediaType, data } },
          { type: "text", text: prompt(locale) },
        ],
      },
    ],
  });
  // Anything but a clean finish (refusal, cut-off, schema failure) has no usable estimate.
  if (response.stop_reason !== "end_turn" || !response.parsed_output) throw new NoEstimate(String(response.stop_reason));

  // The model's numbers are estimates, not trusted input: clamp them to what a food can be.
  const items = response.parsed_output.items
    .filter((item) => item.name.trim())
    .slice(0, MAX_ITEMS)
    .map((item) => ({
      name: item.name.trim().slice(0, 40),
      grams: clampGrams(item.grams),
      kcalPer100g: Math.round(between(item.kcalPer100g, 0, 900)),
      proteinPer100g: round1(between(item.proteinPer100g, 0, 100)),
      carbsPer100g: round1(between(item.carbsPer100g, 0, 100)),
      fatPer100g: round1(between(item.fatPer100g, 0, 100)),
      confidence: between(item.confidence, 0, 1),
    }));
  return { source: "model", items };
}
