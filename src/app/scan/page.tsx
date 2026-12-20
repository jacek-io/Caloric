import type { Metadata } from "next";
import { ScanFlow } from "@/components/scan-flow";

export const metadata: Metadata = { title: "Scan a meal" };

export default function Page() {
  return <ScanFlow />;
}
