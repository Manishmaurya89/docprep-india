import type { Metadata } from "next";
import { MaskPage, metadataFor } from "@/app/_views/tools";

export const metadata: Metadata = metadataFor("mask-aadhaar", "en");

export default function Page() {
  return <MaskPage locale="en" />;
}
