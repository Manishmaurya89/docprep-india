import type { Metadata } from "next";
import { FillPdfPage, metadataFor } from "@/app/_views/tools";

export const metadata: Metadata = metadataFor("fill-pdf", "en");

export default function Page() {
  return <FillPdfPage locale="en" />;
}
