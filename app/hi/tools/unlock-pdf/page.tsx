import type { Metadata } from "next";
import { UnlockPdfPage, metadataFor } from "@/app/_views/tools";

export const metadata: Metadata = metadataFor("unlock-pdf", "hi");

export default function Page() {
  return <UnlockPdfPage locale="hi" />;
}
