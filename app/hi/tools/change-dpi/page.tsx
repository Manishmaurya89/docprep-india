import type { Metadata } from "next";
import { ChangeDpiPage, metadataFor } from "@/app/_views/tools";

export const metadata: Metadata = metadataFor("change-dpi", "hi");

export default function Page() {
  return <ChangeDpiPage locale="hi" />;
}
