import type { Metadata } from "next";
import { SignPdfPage, metadataFor } from "@/app/_views/tools";

export const metadata: Metadata = metadataFor("sign-pdf", "hi");

export default function Page() {
  return <SignPdfPage locale="hi" />;
}
