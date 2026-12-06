import type { Metadata } from "next";
import { BlackAndWhitePage, metadataFor } from "@/app/_views/tools";

export const metadata: Metadata = metadataFor("black-and-white", "hi");

export default function Page() {
  return <BlackAndWhitePage locale="hi" />;
}
