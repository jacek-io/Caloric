import Link from "next/link";
import type { ComponentProps } from "react";

const base =
  "inline-flex min-h-14 items-center justify-center gap-2 rounded-field px-5 text-base font-semibold transition-[background-color,scale] duration-150 ease-ui enabled:active:scale-[.98] disabled:cursor-not-allowed disabled:bg-sunk-2 disabled:text-faint";

/** One primary per screen. `secondary` sits on the page background, `sunk` on a white surface. */
const variants = {
  primary: "bg-ink text-white hover:bg-ink-hover",
  secondary: "bg-surface text-ink hover:bg-sunk",
  sunk: "bg-sunk-2 text-ink hover:bg-line",
} as const;

type Variant = keyof typeof variants;

export function Button({
  variant = "primary",
  className = "",
  ...props
}: ComponentProps<"button"> & { variant?: Variant }) {
  return <button type="button" {...props} className={`${base} ${variants[variant]} ${className}`} />;
}

export function LinkButton({
  variant = "primary",
  className = "",
  ...props
}: ComponentProps<typeof Link> & { variant?: Variant }) {
  return <Link {...props} className={`${base} active:scale-[.98] ${variants[variant]} ${className}`} />;
}

export const textLink =
  "inline-flex min-h-11 items-center font-semibold underline decoration-faint underline-offset-4 hover:decoration-ink";

/** Info box: white on the page background, ink text. Meaning is carried by the icon colour and the title, never a tinted box. */
export function Notice({
  tone,
  title,
  children,
}: {
  tone: "caution" | "error";
  title: string;
  children?: React.ReactNode;
}) {
  return (
    <div className="flex gap-3 rounded-card bg-surface p-4 text-sm">
      <svg
        aria-hidden
        viewBox="0 0 24 24"
        className={`mt-0.5 size-5 shrink-0 ${tone === "caution" ? "text-warning-ink" : "text-negative"}`}
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        {tone === "caution" ? (
          <path d="M12 3l9.5 17h-19L12 3zM12 10v4M12 17.5v.01" />
        ) : (
          <path d="M12 3a9 9 0 100 18 9 9 0 000-18zM12 8v5M12 16.5v.01" />
        )}
      </svg>
      <div>
        <p className="font-semibold">{title}</p>
        {children ? <div className="mt-1 text-muted">{children}</div> : null}
      </div>
    </div>
  );
}
