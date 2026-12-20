import type { Metadata } from "next";
import { ScanFlow } from "@/components/scan-flow";
import { dictionaries, isLocale } from "@/lib/i18n";

export async function generateMetadata({ params }: PageProps<"/[lang]/scan">): Promise<Metadata> {
  const { lang } = await params;
  return isLocale(lang) ? { title: dictionaries[lang].meta.scanTitle } : {};
}

export default function Page() {
  return <ScanFlow />;
}
