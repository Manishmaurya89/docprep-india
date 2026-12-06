import type { Metadata } from "next";
import { SplitBySizePage, metadataFor } from "@/app/_views/tools";

export const metadata: Metadata = metadataFor("split-pdf-by-size", "en");

export default function Page() {
  return <SplitBySizePage locale="en" />;
}
