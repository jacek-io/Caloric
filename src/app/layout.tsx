import type { Metadata, Viewport } from "next";
import { Instrument_Sans } from "next/font/google";
import "./globals.css";

const body = Instrument_Sans({
  variable: "--font-body",
  subsets: ["latin"],
  weight: ["400", "500", "600"],
});

export const metadata: Metadata = {
  title: { default: "Calorie Scan", template: "%s · Calorie Scan" },
  description:
    "Photograph a meal, check the estimate, and log it against your daily calorie goal.",
  appleWebApp: { capable: true, title: "Calorie Scan", statusBarStyle: "default" },
};

export const viewport: Viewport = {
  themeColor: "#eceae6",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${body.variable} h-full antialiased`}>
      <body className="min-h-full">
        <a
          href="#main"
          className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-field focus:bg-ink focus:px-4 focus:py-3 focus:text-white"
        >
          Skip to content
        </a>
        <div className="mx-auto flex min-h-dvh w-full max-w-xl flex-col px-5 sm:px-6">
          {children}
        </div>
      </body>
    </html>
  );
}
