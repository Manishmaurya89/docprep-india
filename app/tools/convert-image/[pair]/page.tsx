import type { Metadata } from "next";
import { ConvertPairPage, convertMetadata, convertStaticParams } from "@/app/_views/tools";

type Params = Promise<{ pair: string }>;

/** Only the listed conversions exist; anything else is a 404. */
export const dynamicParams = false;
export function generateStaticParams() {
  return convertStaticParams();
}

export function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  return convertMetadata({ locale: "en", params });
}

export default function Page({ params }: { params: Params }) {
  return <ConvertPairPage locale="en" params={params} />;
}
