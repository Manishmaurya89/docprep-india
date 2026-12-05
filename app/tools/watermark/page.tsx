import type { Metadata } from "next";
import { WatermarkPage, metadataFor } from "@/app/_views/tools";

export const metadata: Metadata = metadataFor("watermark", "en");

export default function Page() {
  return <WatermarkPage locale="en" />;
}
