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
