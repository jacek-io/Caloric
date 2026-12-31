const PATHS = {
  camera: <><path d="M4 8h3l2-3h6l2 3h3v11H4z" /><circle cx="12" cy="13" r="3.5" /></>,
  close: <path d="M6 6l12 12M18 6L6 18" />,
  back: <path d="M15 5l-7 7 7 7" />,
  minus: <path d="M5 12h14" />,
  plus: <path d="M5 12h14M12 5v14" />,
  cutlery: <path d="M7 3v8a2 2 0 004 0V3M9 11v10M17 3c-2 2-2.5 5-2.5 8H17v10" />,
  caution: <path d="M12 3l9.5 17h-19L12 3zM12 10v4M12 17.5v.01" />,
  error: <path d="M12 3a9 9 0 100 18 9 9 0 000-18zM12 8v5M12 16.5v.01" />,
  settings: <><path d="M4 7h9M19 7h1M4 17h1M11 17h9" /><circle cx="16" cy="7" r="2.5" /><circle cx="8" cy="17" r="2.5" /></>,
} as const;

/** One pictogram per meal of the day: sunrise, sun, moon, apple. Shared by the ring, its key and the meal headings. */
export const SLOT_GLYPHS = {
  breakfast: <path d="M5 17a7 7 0 0114 0M2 17h20M12 4v3M4.6 9.6l2 2M19.4 9.6l-2 2" />,
  lunch: <><circle cx="12" cy="12" r="4" /><path d="M12 2.5v2.5M12 19v2.5M2.5 12H5M19 12h2.5M5.3 5.3L7 7M17 17l1.7 1.7M5.3 18.7L7 17M17 7l1.7-1.7" /></>,
  dinner: <path d="M20 14.5A8.5 8.5 0 119.5 4a6.5 6.5 0 0010.5 10.5z" />,
  snack: <path d="M12 8.5c-2.2-1.9-6.5-.9-6.5 4 0 4.3 3.3 8.3 6.5 6 3.2 2.3 6.5-1.7 6.5-6 0-4.9-4.3-5.9-6.5-4zM12 8.5c0-2.2 1-3.7 3-4.5" />,
} as const;

export function SlotIcon({ slot }: { slot: keyof typeof SLOT_GLYPHS }) {
  return (
    <span className={`key-icon slot-${slot}`} aria-hidden>
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
        {SLOT_GLYPHS[slot]}
      </svg>
    </span>
  );
}

/** Decorative line icon; the control around it carries the accessible name. */
export function Icon({ name, width = 2 }: { name: keyof typeof PATHS; width?: number }) {
  return (
    <svg aria-hidden viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={width} strokeLinecap="round" strokeLinejoin="round">
      {PATHS[name]}
    </svg>
  );
}

/** Info box: white on the page background. Meaning is carried by the icon colour and the title, never a tinted box. */
export function Notice({ tone, title, children }: { tone: "caution" | "error"; title: string; children?: React.ReactNode }) {
  return (
    <div className={`card notice ${tone}`}>
      <Icon name={tone} />
      <div>
        <p><strong>{title}</strong></p>
        {children ? <p>{children}</p> : null}
      </div>
    </div>
  );
}
