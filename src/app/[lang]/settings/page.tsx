import type { Metadata } from "next";
import { Settings } from "@/components/settings";
import { dictionaries, isLocale } from "@/lib/i18n";

export async function generateMetadata({ params }: PageProps<"/[lang]/settings">): Promise<Metadata> {
  const { lang } = await params;
  return isLocale(lang) ? { title: dictionaries[lang].settings.title } : {};
}

export default function Page() {
  return <Settings />;
}
