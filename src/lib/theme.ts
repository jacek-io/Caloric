"use client";

import { useSyncExternalStore } from "react";

/** "system" leaves the choice to the stylesheet's media query; an explicit theme overrides it. */
export const themes = ["system", "light", "dark"] as const;
export type Theme = (typeof themes)[number];
const KEY = "calorie-scan:theme";
const listeners = new Set<() => void>();
let fallback: Theme = "system"; // used when storage is blocked

function read(): Theme {
  try {
    const saved = localStorage.getItem(KEY);
    return (themes as readonly string[]).includes(saved ?? "") ? (saved as Theme) : fallback;
  } catch {
    return fallback;
  }
}

export function applyTheme(theme: Theme = read()) {
  if (theme === "system") delete document.documentElement.dataset.theme;
  else document.documentElement.dataset.theme = theme;
}

export function setTheme(theme: Theme) {
  fallback = theme;
  try {
    localStorage.setItem(KEY, theme);
  } catch {
    /* the choice still applies for this visit */
  }
  applyTheme(theme);
  listeners.forEach((l) => l());
}

export function useTheme(): Theme {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    read,
    () => "system",
  );
}
