"use client";

import { useEffect } from "react";
import { applyTheme } from "@/lib/theme";

/** App-wide behaviour with no markup of its own. */
export function Chrome() {
  useEffect(() => {
    applyTheme();
    // A fixed bar must not cover the control that has keyboard focus (WCAG 2.4.11).
    const keepClear = (event: FocusEvent) => {
      const target = event.target as HTMLElement;
      const bars = [...document.querySelectorAll<HTMLElement>(".action-bar > div")];
      const bar = bars.find((b) => b.getClientRects().length); // hidden routes stay mounted
      if (!bar || bar.contains(target)) return;
      const gap = target.getBoundingClientRect().bottom - (bar.getBoundingClientRect().top - 16);
      if (gap > 0) scrollBy(0, gap);
    };
    document.addEventListener("focusin", keepClear);
    return () => document.removeEventListener("focusin", keepClear);
  }, []);
  return null;
}
