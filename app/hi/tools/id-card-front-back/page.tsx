import type { Metadata } from "next";
import { IdCardPage, metadataFor } from "@/app/_views/tools";

export const metadata: Metadata = metadataFor("id-card-front-back", "hi");

export default function Page() {
  return <IdCardPage locale="hi" />;
}
