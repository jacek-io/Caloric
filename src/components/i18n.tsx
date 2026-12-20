"use client";

import { createContext, useContext } from "react";
import { dictionaries, type Dictionary, type Locale } from "@/lib/i18n";

const LocaleContext = createContext<Locale>("en");

const numberFormats: Record<Locale, Intl.NumberFormat> = {
  en: new Intl.NumberFormat("en"),
  pl: new Intl.NumberFormat("pl"),
};

export function LocaleProvider({ locale, children }: { locale: Locale; children: React.ReactNode }) {
  return <LocaleContext value={locale}>{children}</LocaleContext>;
}

/** `t` is the dictionary, `n` formats a number for the locale, `path` prefixes a route with the locale. */
export function useI18n(): {
  locale: Locale;
  t: Dictionary;
  n: (value: number) => string;
  path: (route: string) => string;
} {
  const locale = useContext(LocaleContext);
  return {
    locale,
    t: dictionaries[locale],
    n: (value) => numberFormats[locale].format(value),
    path: (route) => `/${locale}${route === "/" ? "" : route}`,
  };
}
