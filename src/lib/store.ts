"use client";

import { isDemoMeal } from "./demo";
import { useSyncExternalStore } from "react";
import { clampGrams } from "./nutrition";
import { SLOTS, type FoodItem, type Meal, type Slot } from "./types";

/** Local-only persistence. Swap this module for a synced backend later; the UI only uses these exports. */
const KEY = "calorie-scan:v1";
export const GOAL_MIN = 800;
export const GOAL_MAX = 6000;

export type State = { goal: number; meals: Meal[] };
const DEFAULT: State = { goal: 2000, meals: [] };

let cachedRaw: string | null | undefined;
let cached: State = DEFAULT;
const listeners = new Set<() => void>();

const within = (value: unknown, min: number, max: number, fallback: number) => {
  const x = Number(value);
  return Number.isFinite(x) && x >= min && x <= max ? x : fallback;
};

/** Saved data is untrusted: another version, another tab or a hand edit may have written it. Keep only what is well formed. */
function sanitize(raw: unknown): State {
  const source = (raw ?? {}) as { goal?: unknown; meals?: unknown };
  const meals = (Array.isArray(source.meals) ? source.meals : []).flatMap((meal): Meal[] => {
    if (!meal || typeof meal.id !== "string" || Number.isNaN(Date.parse(meal.loggedAt))) return [];
    const items = (Array.isArray(meal.items) ? meal.items : []).flatMap((item: Record<string, unknown> | null): FoodItem[] => {
      if (!item || typeof item.id !== "string" || typeof item.name !== "string" || !item.name.trim()) return [];
      return [{
        id: item.id,
        name: item.name.slice(0, 80),
        grams: clampGrams(Number(item.grams)),
        kcalPer100g: within(item.kcalPer100g, 0, 900, 0),
        proteinPer100g: within(item.proteinPer100g, 0, 100, 0),
        carbsPer100g: within(item.carbsPer100g, 0, 100, 0),
        fatPer100g: within(item.fatPer100g, 0, 100, 0),
      }];
    });
    if (!items.length) return [];
    const slot = (SLOTS as readonly string[]).includes(meal.slot) ? { slot: meal.slot as Slot } : {};
    return [{ id: meal.id, loggedAt: meal.loggedAt, thumbnail: typeof meal.thumbnail === "string" ? meal.thumbnail : null, items, ...slot }];
  });
  return { goal: Math.round(within(source.goal, GOAL_MIN, GOAL_MAX, DEFAULT.goal)), meals };
}

function read(): State {
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(KEY);
  } catch {
    return cached;
  }
  if (raw === cachedRaw) return cached;
  cachedRaw = raw;
  try {
    cached = raw ? sanitize(JSON.parse(raw)) : DEFAULT;
  } catch {
    cached = DEFAULT;
  }
  return cached;
}

function write(next: State): boolean {
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    // Storage is full: photos are the bulk of it, so let go of thumbnails older than two weeks and try once more.
    const cutoff = Date.now() - 14 * 864e5;
    const lean = { ...next, meals: next.meals.map((m) => (Date.parse(m.loggedAt) < cutoff ? { ...m, thumbnail: null } : m)) };
    try {
      localStorage.setItem(KEY, JSON.stringify(lean));
    } catch {
      return false; // still full, or storage is blocked
    }
  }
  listeners.forEach((l) => l());
  return true;
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  window.addEventListener("storage", listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", listener);
  };
}

/** Returns null during server render and hydration, then the stored state. */
export function useStore(): State | null {
  return useSyncExternalStore<State | null>(subscribe, read, () => null);
}

export function addMeal(meal: Meal): boolean {
  const s = read();
  return write({ ...s, meals: [meal, ...s.meals] });
}

export function removeMeal(id: string): boolean {
  const s = read();
  return write({ ...s, meals: s.meals.filter((m) => m.id !== id) });
}

export function updateMeal(id: string, items: FoodItem[], slot: Slot): boolean {
  const s = read();
  return write({ ...s, meals: s.meals.map((m) => (m.id === id ? { ...m, items, slot } : m)) });
}

export function addDemoMeals(meals: Meal[]): boolean {
  const s = read();
  return write({ ...s, meals: [...meals, ...s.meals.filter((m) => !isDemoMeal(m))] });
}

export function removeDemoMeals(): boolean {
  const s = read();
  return write({ ...s, meals: s.meals.filter((m) => !isDemoMeal(m)) });
}

/** Back to a first run: no meals, default goal. Language and theme are kept. */
export function resetAll(): boolean {
  return write(DEFAULT);
}

export function setGoal(goal: number): boolean {
  return write({ ...read(), goal });
}
