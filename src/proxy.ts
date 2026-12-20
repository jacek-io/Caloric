import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

// Kept self-contained on purpose: Proxy should not rely on shared app modules.
const locales = ["en", "pl"];
const defaultLocale = "en";

function pickLocale(request: NextRequest): string {
  const saved = request.cookies.get("lang")?.value;
  if (saved && locales.includes(saved)) return saved;
  const accepted = (request.headers.get("accept-language") ?? "")
    .split(",")
    .map((part) => {
      const [tag, q] = part.trim().split(";q=");
      return { lang: tag.toLowerCase().split("-")[0], q: q ? Number(q) : 1 };
    })
    .sort((a, b) => b.q - a.q);
  return accepted.find((a) => locales.includes(a.lang))?.lang ?? defaultLocale;
}

export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  if (locales.some((l) => pathname === `/${l}` || pathname.startsWith(`/${l}/`))) return;
  const url = request.nextUrl.clone();
  url.pathname = `/${pickLocale(request)}${pathname === "/" ? "" : pathname}`;
  return NextResponse.redirect(url);
}

export const config = {
  // Pages only: skip Next internals, the API, and anything with a file extension (icons, manifest).
  matcher: ["/((?!_next|api|.*\\..*).*)"],
};
