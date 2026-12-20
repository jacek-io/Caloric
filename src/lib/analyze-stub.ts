import type { Locale } from "./i18n";
import type { AnalyzeResponse } from "./types";

type StubItem = AnalyzeResponse["items"][number];

/**
 * Placeholder recogniser. It does NOT look at the photo: it returns one of three
 * fixed plates, chosen by file size so the same photo gives the same answer.
 * Replace `analyzePhoto` with a real vision call; keep the return shape.
 */
const PLATES: StubItem[][] = [
  [
    { name: "Grilled chicken breast", grams: 150, kcalPer100g: 165, proteinPer100g: 31, carbsPer100g: 0, fatPer100g: 3.6, confidence: 0.91 },
    { name: "Basmati rice, cooked", grams: 180, kcalPer100g: 130, proteinPer100g: 2.7, carbsPer100g: 28, fatPer100g: 0.3, confidence: 0.84 },
    { name: "Steamed broccoli", grams: 90, kcalPer100g: 35, proteinPer100g: 2.4, carbsPer100g: 7, fatPer100g: 0.4, confidence: 0.88 },
    { name: "Olive oil", grams: 8, kcalPer100g: 884, proteinPer100g: 0, carbsPer100g: 0, fatPer100g: 100, confidence: 0.42 },
  ],
  [
    { name: "Sourdough toast", grams: 70, kcalPer100g: 259, proteinPer100g: 9, carbsPer100g: 49, fatPer100g: 2, confidence: 0.9 },
    { name: "Avocado", grams: 80, kcalPer100g: 160, proteinPer100g: 2, carbsPer100g: 9, fatPer100g: 15, confidence: 0.86 },
    { name: "Poached egg", grams: 100, kcalPer100g: 143, proteinPer100g: 12.6, carbsPer100g: 0.7, fatPer100g: 9.5, confidence: 0.79 },
  ],
  [
    { name: "Spaghetti, cooked", grams: 220, kcalPer100g: 158, proteinPer100g: 5.8, carbsPer100g: 31, fatPer100g: 0.9, confidence: 0.93 },
    { name: "Tomato and beef ragù", grams: 160, kcalPer100g: 118, proteinPer100g: 8, carbsPer100g: 5, fatPer100g: 7, confidence: 0.71 },
    { name: "Parmesan, grated", grams: 12, kcalPer100g: 431, proteinPer100g: 38, carbsPer100g: 4, fatPer100g: 29, confidence: 0.48 },
  ],
];

const PL_NAMES: Record<string, string> = {
  "Grilled chicken breast": "Grillowana pierś z kurczaka",
  "Basmati rice, cooked": "Ryż basmati, ugotowany",
  "Steamed broccoli": "Brokuły na parze",
  "Olive oil": "Oliwa z oliwek",
  "Sourdough toast": "Tost z chleba na zakwasie",
  "Avocado": "Awokado",
  "Poached egg": "Jajko w koszulce",
  "Spaghetti, cooked": "Spaghetti, ugotowane",
  "Tomato and beef ragù": "Ragù wołowe z pomidorami",
  "Parmesan, grated": "Parmezan, tarty",
};

export async function analyzePhoto(image: Blob, locale: Locale): Promise<AnalyzeResponse> {
  await new Promise((r) => setTimeout(r, 1200)); // stand-in for model latency
  const items = PLATES[image.size % PLATES.length];
  return {
    source: "stub",
    items: locale === "pl" ? items.map((i) => ({ ...i, name: PL_NAMES[i.name] ?? i.name })) : items,
  };
}
