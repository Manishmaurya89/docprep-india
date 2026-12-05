import type { Metadata } from "next";
import { PageNumbersPage, metadataFor } from "@/app/_views/tools";

export const metadata: Metadata = metadataFor("pdf-page-numbers", "en");

export default function Page() {
  return <PageNumbersPage locale="en" />;
}
