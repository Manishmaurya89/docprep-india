import type { Metadata } from "next";
import { PassportSheetPage, metadataFor } from "@/app/_views/tools";

export const metadata: Metadata = metadataFor("passport-photo-sheet", "hi");

export default function Page() {
  return <PassportSheetPage locale="hi" />;
}
