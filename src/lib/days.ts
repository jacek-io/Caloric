import { isSameLocalDay } from "./nutrition";
import type { Locale } from "./i18n";
import { SLOTS, type Meal, type Slot } from "./types";

/** Days are addressed as local "YYYY-MM-DD" keys. `null` always means today. */
export const dayKey = (date: Date): string =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;

export function parseDay(key: string): Date {
  const [y, m, d] = key.split("-").map(Number);
  return new Date(y, m - 1, d);
}

export const longDate = (date: Date, locale: Locale): string =>
  date.toLocaleDateString(locale, { weekday: "long", day: "numeric", month: "long" });

/** Timestamp for a meal logged on a day: now for today, midday for a day being filled in afterwards. */
export function stampFor(key: string | null): string {
  if (!key) return new Date().toISOString();
  const date = parseDay(key);
  date.setHours(12);
  return date.toISOString();
}

/** A past day from a "#day-YYYY-MM-DD" hash, or null for today, a future day or anything malformed. */
export function dayFromHash(hash: string, todayKey: string): string | null {
  const key = /^#day-(\d{4}-\d{2}-\d{2})$/.exec(hash)?.[1];
  return key && key < todayKey && dayKey(parseDay(key)) === key ? key : null;
}

/** Which meal of the day: what the person chose, else a guess from the clock. Snacks can only be chosen. */
export function slotAt(date: Date): Slot {
  const h = date.getHours();
  return h >= 4 && h < 11 ? "breakfast" : h >= 11 && h < 16 ? "lunch" : h >= 16 && h < 22 ? "dinner" : "snack";
}
export const slotOf = (meal: Meal): Slot =>
  meal.slot && (SLOTS as readonly string[]).includes(meal.slot) ? meal.slot : slotAt(new Date(meal.loggedAt));

/** Macro targets follow the goal: 20% of energy from protein, 50% carbs, 30% fat (4, 4 and 9 kcal per g). */
export const macroTargets = (goal: number) => ({
  protein: Math.round((goal * 0.2) / 4),
  carbs: Math.round((goal * 0.5) / 4),
  fat: Math.round((goal * 0.3) / 9),
});

/** Meals worth offering again: one per distinct set of foods, most often logged first, minus what is already on this day. */
export function recentMeals(meals: Meal[], date: Date): Meal[] {
  const signature = (meal: Meal) => meal.items.map((i) => i.name.trim().toLowerCase()).sort().join("|");
  const onDay = new Set(meals.filter((m) => isSameLocalDay(m.loggedAt, date)).map(signature));
  const groups = new Map<string, { meal: Meal; count: number }>();
  for (const meal of meals) {
    if (!meal.items.length) continue;
    const key = signature(meal);
    if (onDay.has(key)) continue;
    const group = groups.get(key);
    if (!group) groups.set(key, { meal, count: 1 });
    else {
      group.count++;
      if (meal.loggedAt > group.meal.loggedAt) group.meal = meal;
    }
  }
  return [...groups.values()]
    .sort((a, b) => b.count - a.count || (a.meal.loggedAt < b.meal.loggedAt ? 1 : -1))
    .slice(0, 3)
    .map((group) => group.meal);
}
