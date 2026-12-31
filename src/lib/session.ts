"use client";

import { useSyncExternalStore } from "react";
import { LOW_CONFIDENCE } from "./nutrition";
import type { AnalyzeResponse, FoodItem, Meal, Slot } from "./types";

/**
 * The scan in progress. It lives outside the scan screen so an estimate keeps running, and stays
 * reviewable, while the person is on another screen. In memory only: a reload starts a fresh scan.
 */
export type Photo = { upload: Blob; preview: string; thumbnail: string };
/** Items in review carry the estimate they started from, so the portion chips have something to multiply. */
export type ReviewItem = FoodItem & { baseGrams: number; confirmed: boolean };
export type Phase =
  | { name: "capture"; error?: string }
  | { name: "analysing"; photo: Photo }
  | { name: "failed"; photo: Photo; offline: boolean }
  | { name: "review"; photo: Photo | null; source: AnalyzeResponse["source"] | "manual" | "edit" };
export type Undo = { type: "removed"; meal: Meal } | { type: "logged"; id: string };

export type Session = {
  phase: Phase;
  items: ReviewItem[];
  /** Id of the logged meal open in the review screen. */
  editing: string | null;
  /** The day the meal will be logged on; null is today. */
  scanDay: string | null;
  /** Meal of the day chosen in review; null until the person picks, then the clock decides. */
  slot: Slot | null;
  saveError: boolean;
  undo: Undo | null;
};

const INITIAL: Session = { phase: { name: "capture" }, items: [], editing: null, scanDay: null, slot: null, saveError: false, undo: null };
let session = INITIAL;
let request: AbortController | null = null;
const listeners = new Set<() => void>();

export const getSession = () => session;
export function setSession(patch: Partial<Session>) {
  session = { ...session, ...patch };
  listeners.forEach((l) => l());
}
export function useSession(): Session {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    getSession,
    () => INITIAL,
  );
}

export const forReview = (item: FoodItem, confirmed = false): ReviewItem => ({ ...item, baseGrams: item.grams, confirmed });
/** Flagged by the recogniser and not yet checked by the person. Any portion change counts as a check. */
export const isUnsure = (item: ReviewItem) =>
  item.confidence !== undefined && item.confidence < LOW_CONFIDENCE && !item.confirmed;

export function patchItem(id: string, change: Partial<ReviewItem>) {
  setSession({ items: session.items.map((i) => (i.id === id ? { ...i, ...change } : i)) });
}

/** Back to an empty capture screen. Keeps `scanDay` and `undo`. */
export function resetScan() {
  request?.abort();
  request = null;
  setSession({ phase: { name: "capture" }, items: [], editing: null, slot: null, saveError: false });
}

/** Sends the photo for an estimate. `onSettled` fires when it lands, wherever the person is by then. */
export async function analyse(photo: Photo, locale: string, onSettled?: (outcome: "ready" | "failed") => void) {
  request?.abort();
  const controller = new AbortController();
  request = controller;
  setSession({ phase: { name: "analysing", photo }, items: [], saveError: false });
  try {
    const body = new FormData();
    body.append("image", photo.upload, "meal.jpg");
    body.append("lang", locale);
    const res = await fetch("/api/analyze", { method: "POST", body, signal: controller.signal });
    if (!res.ok) throw new Error(String(res.status));
    const data = (await res.json()) as AnalyzeResponse;
    if (controller.signal.aborted) return;
    setSession({
      items: data.items.map((i) => forReview({ ...i, id: crypto.randomUUID() })),
      phase: { name: "review", photo, source: data.source },
    });
    onSettled?.("ready");
  } catch {
    if (controller.signal.aborted) return;
    setSession({ phase: { name: "failed", photo, offline: !navigator.onLine } });
    onSettled?.("failed");
  }
}
