import type { Metadata } from "next";
import { JoinPhotoSignaturePage, metadataFor } from "@/app/_views/tools";

export const metadata: Metadata = metadataFor("join-photo-signature", "hi");

export default function Page() {
  return <JoinPhotoSignaturePage locale="hi" />;
}
