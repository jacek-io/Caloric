import Link from "next/link";
import type { ComponentProps } from "react";

const base =
  "inline-flex min-h-12 items-center justify-center gap-2 rounded-(--radius-control) px-5 text-base font-semibold transition-colors disabled:cursor-not-allowed aria-disabled:cursor-not-allowed";

const variants = {
  primary:
    "bg-accent text-white hover:bg-accent-hover active:bg-accent-press disabled:bg-sunken disabled:text-muted aria-disabled:bg-sunken aria-disabled:text-muted",
  secondary:
    "border border-line-strong bg-surface text-ink hover:bg-sunken active:bg-line disabled:text-muted",
  quiet: "text-ink underline decoration-line-strong underline-offset-4 hover:decoration-ink",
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
  return <Link {...props} className={`${base} ${variants[variant]} ${className}`} />;
}

export function Notice({
  tone,
  title,
  children,
}: {
  tone: "caution" | "error";
  title: string;
  children?: React.ReactNode;
}) {
  const styles =
    tone === "caution"
      ? "bg-caution-bg text-caution-ink border-caution-ink/30"
      : "bg-surface text-ink border-danger";
  return (
    <div className={`rounded-(--radius-control) border px-4 py-3 text-sm ${styles}`}>
      <p className="font-semibold">{title}</p>
      {children ? <div className="mt-1">{children}</div> : null}
    </div>
  );
}
