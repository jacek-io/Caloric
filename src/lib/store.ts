"use client";

import { useSyncExternalStore } from "react";
import type { Meal } from "./types";

/** Local-only persistence. Swap this module for a synced backend later; the UI only uses these exports. */
const KEY = "calorie-scan:v1";

export type State = { goal: number; meals: Meal[] };
const DEFAULT: State = { goal: 2000, meals: [] };

let cachedRaw: string | null | undefined;
let cached: State = DEFAULT;
const listeners = new Set<() => void>();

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
    cached = raw ? { ...DEFAULT, ...(JSON.parse(raw) as Partial<State>) } : DEFAULT;
  } catch {
    cached = DEFAULT;
  }
  return cached;
}

function write(next: State): boolean {
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    return false; // storage full or blocked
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

export function setGoal(goal: number): boolean {
  return write({ ...read(), goal });
}
