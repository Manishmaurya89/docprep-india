import type { Metadata } from "next";
import { BatchCompressPage, metadataFor } from "@/app/_views/tools";

export const metadata: Metadata = metadataFor("batch-compress-images", "hi");

export default function Page() {
  return <BatchCompressPage locale="hi" />;
}
