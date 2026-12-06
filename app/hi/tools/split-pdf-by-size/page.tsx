import type { Metadata } from "next";
import { SplitBySizePage, metadataFor } from "@/app/_views/tools";

export const metadata: Metadata = metadataFor("split-pdf-by-size", "hi");

export default function Page() {
  return <SplitBySizePage locale="hi" />;
}
