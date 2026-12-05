import type { Metadata } from "next";
import { WatermarkPage, metadataFor } from "@/app/_views/tools";

export const metadata: Metadata = metadataFor("watermark", "hi");

export default function Page() {
  return <WatermarkPage locale="hi" />;
}
