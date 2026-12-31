"use client";

/**
 * Screen-reader announcements go through one region in the layout that never re-renders,
 * so they are read reliably whatever screen swaps underneath.
 */
export function say(text: string) {
  const live = document.getElementById("live");
  if (!live) return;
  live.textContent = "";
  requestAnimationFrame(() => (live.textContent = text));
}
