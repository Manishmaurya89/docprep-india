import type { Metadata } from "next";
import { UnlockPdfPage, metadataFor } from "@/app/_views/tools";

export const metadata: Metadata = metadataFor("unlock-pdf", "en");

export default function Page() {
  return <UnlockPdfPage locale="en" />;
}
