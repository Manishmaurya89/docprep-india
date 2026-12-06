import type { Metadata } from "next";
import { ResizePdfPage, metadataFor } from "@/app/_views/tools";

export const metadata: Metadata = metadataFor("resize-pdf", "hi");

export default function Page() {
  return <ResizePdfPage locale="hi" />;
}
