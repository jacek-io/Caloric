import type { Metadata, Viewport } from "next";
import { Instrument_Sans } from "next/font/google";
import { notFound } from "next/navigation";
import { Chrome } from "@/components/chrome";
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
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#faf9f5" },
    { media: "(prefers-color-scheme: dark)", color: "#262624" },
  ],
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default async function RootLayout({ children, params }: LayoutProps<"/[lang]">) {
  const { lang } = await params;
  if (!isLocale(lang)) notFound();
  return (
    <html lang={lang} className={body.variable}>
      <body>
        <a className="skip" href="#main">{dictionaries[lang].skip}</a>
        <LocaleProvider locale={lang}>
          <div className="shell">{children}</div>
        </LocaleProvider>
        <div className="sr-only" id="live" role="status" aria-live="polite" />
        <Chrome />
      </body>
    </html>
  );
}
