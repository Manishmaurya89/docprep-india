import type { Metadata } from "next";
import { RemoveDetailsPage, metadataFor } from "@/app/_views/tools";

export const metadata: Metadata = metadataFor("remove-metadata", "en");

export default function Page() {
  return <RemoveDetailsPage locale="en" />;
}
