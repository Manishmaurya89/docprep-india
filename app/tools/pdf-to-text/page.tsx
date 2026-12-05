import type { Metadata } from "next";
import { PdfToTextPage, metadataFor } from "@/app/_views/tools";

export const metadata: Metadata = metadataFor("pdf-to-text", "en");

export default function Page() {
  return <PdfToTextPage locale="en" />;
}
