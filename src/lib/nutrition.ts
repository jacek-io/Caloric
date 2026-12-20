import type { FoodItem, Meal, Totals } from "./types";

export const LOW_CONFIDENCE = 0.6;
export const GRAMS_MIN = 1;
export const GRAMS_MAX = 2000;

export function itemKcal(item: Pick<FoodItem, "grams" | "kcalPer100g">): number {
  return Math.round((item.grams * item.kcalPer100g) / 100);
}

export function sumItems(items: FoodItem[]): Totals {
  const t = items.reduce(
    (acc, i) => {
      const f = i.grams / 100;
      acc.kcal += i.kcalPer100g * f;
      acc.protein += i.proteinPer100g * f;
      acc.carbs += i.carbsPer100g * f;
      acc.fat += i.fatPer100g * f;
      return acc;
    },
    { kcal: 0, protein: 0, carbs: 0, fat: 0 },
  );
  return {
    kcal: Math.round(t.kcal),
    protein: Math.round(t.protein),
    carbs: Math.round(t.carbs),
    fat: Math.round(t.fat),
  };
}

export function sumMeals(meals: Meal[]): Totals {
  return sumItems(meals.flatMap((m) => m.items));
}

export function isSameLocalDay(iso: string, day: Date): boolean {
  const d = new Date(iso);
  return (
    d.getFullYear() === day.getFullYear() &&
    d.getMonth() === day.getMonth() &&
    d.getDate() === day.getDate()
  );
}

export function clampGrams(n: number): number {
  if (!Number.isFinite(n)) return GRAMS_MIN;
  return Math.min(GRAMS_MAX, Math.max(GRAMS_MIN, Math.round(n)));
}

export const fmt = new Intl.NumberFormat("en");
