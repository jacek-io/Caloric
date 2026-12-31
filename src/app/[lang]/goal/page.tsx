import type { Metadata } from "next";
import { GoalCalc } from "@/components/goal-calc";
import { dictionaries, isLocale } from "@/lib/i18n";

export async function generateMetadata({ params }: PageProps<"/[lang]/goal">): Promise<Metadata> {
  const { lang } = await params;
  return isLocale(lang) ? { title: dictionaries[lang].calc.title } : {};
}

export default function Page() {
  return <GoalCalc />;
}
