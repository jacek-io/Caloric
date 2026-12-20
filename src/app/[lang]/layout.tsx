import type { Metadata, Viewport } from "next";
import { Instrument_Sans } from "next/font/google";
import { notFound } from "next/navigation";
import { LocaleProvider } from "@/components/i18n";
import { dictionaries, isLocale, locales } from "@/lib/i18n";
import "../globals.css";

const body = Instrument_Sans({
  variable: "--font-body",
  subsets: ["latin", "latin-ext"],
  weight: ["400", "500", "600"],
});

export function generateStaticParams() {
  return locales.map((lang) => ({ lang }));
}

export async function generateMetadata({ params }: LayoutProps<"/[lang]">): Promise<Metadata> {
  const { lang } = await params;
  if (!isLocale(lang)) return {};
  return {
    title: { default: "Calorie Scan", template: "%s · Calorie Scan" },
    description: dictionaries[lang].meta.description,
    appleWebApp: { capable: true, title: "Calorie Scan", statusBarStyle: "default" },
    alternates: { languages: { en: "/en", pl: "/pl" } },
  };
}

export const viewport: Viewport = {
  themeColor: "#eceae6",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default async function RootLayout({ children, params }: LayoutProps<"/[lang]">) {
  const { lang } = await params;
  if (!isLocale(lang)) notFound();
  return (
    <html lang={lang} className={`${body.variable} h-full antialiased`}>
      <body className="min-h-full">
        <a
          href="#main"
          className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-field focus:bg-ink focus:px-4 focus:py-3 focus:text-white"
        >
          {dictionaries[lang].skip}
        </a>
        <LocaleProvider locale={lang}>
          <div className="mx-auto flex min-h-dvh w-full max-w-xl flex-col px-5 sm:px-6">
            {children}
          </div>
        </LocaleProvider>
      </body>
    </html>
  );
}
