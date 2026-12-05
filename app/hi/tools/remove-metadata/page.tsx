import type { Metadata } from "next";
import { RemoveDetailsPage, metadataFor } from "@/app/_views/tools";

export const metadata: Metadata = metadataFor("remove-metadata", "hi");

export default function Page() {
  return <RemoveDetailsPage locale="hi" />;
}
