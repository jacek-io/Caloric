/** Nutrition values are per 100 g so that changing the portion recalculates everything. */
export type FoodItem = {
  id: string;
  name: string;
  grams: number;
  kcalPer100g: number;
  proteinPer100g: number;
  carbsPer100g: number;
  fatPer100g: number;
  /** 0–1 from the recogniser. Absent for items the person typed in. */
  confidence?: number;
};

export const SLOTS = ["breakfast", "lunch", "dinner", "snack"] as const;
export type Slot = (typeof SLOTS)[number];

export type Meal = {
  id: string;
  /** ISO timestamp of when the meal was logged. */
  loggedAt: string;
  /** Small JPEG data URL, or null when the meal was entered without a photo. */
  thumbnail: string | null;
  items: FoodItem[];
  /** Meal of the day the person chose. Absent on older meals: then it is guessed from the clock. */
  slot?: Slot;
};

export type AnalyzeResponse = {
  /** "stub" until a real recogniser is connected. */
  source: "stub" | "model";
  items: Omit<FoodItem, "id">[];
};

export type Totals = { kcal: number; protein: number; carbs: number; fat: number };
