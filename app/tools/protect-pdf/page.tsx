import type { Metadata } from "next";
import { ProtectPdfPage, metadataFor } from "@/app/_views/tools";

export const metadata: Metadata = metadataFor("protect-pdf", "en");

export default function Page() {
  return <ProtectPdfPage locale="en" />;
}
