import type { Metadata } from "next";
import { CleanSignaturePage, metadataFor } from "@/app/_views/tools";

export const metadata: Metadata = metadataFor("clean-signature", "en");

export default function Page() {
  return <CleanSignaturePage locale="en" />;
}
