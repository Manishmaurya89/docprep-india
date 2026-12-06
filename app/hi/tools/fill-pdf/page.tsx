import type { Metadata } from "next";
import { FillPdfPage, metadataFor } from "@/app/_views/tools";

export const metadata: Metadata = metadataFor("fill-pdf", "hi");

export default function Page() {
  return <FillPdfPage locale="hi" />;
}
