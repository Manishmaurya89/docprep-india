import type { Metadata } from "next";
import { ImageToTextPage, metadataFor } from "@/app/_views/tools";

export const metadata: Metadata = metadataFor("image-to-text", "hi");

export default function Page() {
  return <ImageToTextPage locale="hi" />;
}
