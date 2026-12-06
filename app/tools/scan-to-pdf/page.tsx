import type { Metadata } from "next";
import { ScanToPdfPage, metadataFor } from "@/app/_views/tools";

export const metadata: Metadata = metadataFor("scan-to-pdf", "en");

export default function Page() {
  return <ScanToPdfPage locale="en" />;
}
