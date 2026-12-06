import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/layout/PageHeader";
import { ToolCard } from "@/components/layout/ToolCard";
import { ToolSearch } from "@/components/layout/ToolSearch";
import { toolIconName } from "@/components/layout/ToolIcon";
import { Icon } from "@/components/ui/icons";
import { ConvertLinks } from "@/components/workspace/ConvertLinks";
import { SizeLinks } from "@/components/workspace/SizeLinks";
import { ToolShell } from "@/components/workspace/ToolShell";
import { type DocumentType, DOCUMENT_TYPES } from "@/data/exam-requirements/constants";
import { CustomPresetBuilder } from "@/features/exam-preparation/components/CustomPresetBuilder";
import type { DraftDocument } from "@/features/exam-preparation/custom-preset";
import { CompressTool } from "@/features/image-tools/CompressTool";
import { ConvertTool } from "@/features/image-tools/ConvertTool";
import { CropRotateTool } from "@/features/image-tools/CropRotateTool";
import { ResizeTool } from "@/features/image-tools/ResizeTool";
import { CompressPdfTool } from "@/features/pdf-tools/CompressPdfTool";
import { IdCardTool } from "@/features/id-card/IdCardTool";
import { SignPdfTool } from "@/features/sign-pdf/SignPdfTool";
import { CleanSignatureTool } from "@/features/clean-signature/CleanSignatureTool";
import { PageNumbersTool } from "@/features/page-numbers/PageNumbersTool";
import { RemoveDetailsTool } from "@/features/remove-details/RemoveDetailsTool";
import { BatchCompressTool } from "@/features/batch-compress/BatchCompressTool";
import { UnlockPdfTool } from "@/features/pdf-password/UnlockPdfTool";
import { ProtectPdfTool } from "@/features/pdf-password/ProtectPdfTool";
import { PdfToTextTool } from "@/features/pdf-text/PdfToTextTool";
import { ChangeDpiTool } from "@/features/change-dpi/ChangeDpiTool";
import { SplitBySizeTool } from "@/features/split-by-size/SplitBySizeTool";
import { ResizePdfTool } from "@/features/resize-pdf/ResizePdfTool";
import { BlackAndWhiteTool } from "@/features/black-and-white/BlackAndWhiteTool";
import { PassportSheetTool } from "@/features/passport-sheet/PassportSheetTool";
import { JoinPhotoSignatureTool } from "@/features/join-photo-signature/JoinPhotoSignatureTool";
import { MaskTool } from "@/features/mask/MaskTool";
import { FillPdfTool } from "@/features/fill-pdf/FillPdfTool";
import { ScanTool } from "@/features/scan/ScanTool";
import { ImageToTextTool } from "@/features/image-to-text/ImageToTextTool";
import { WatermarkTool } from "@/features/watermark/WatermarkTool";
import { ExtractTool } from "@/features/pdf-tools/ExtractTool";
import { ImagesToPdfTool } from "@/features/pdf-tools/ImagesToPdfTool";
import { MergeTool } from "@/features/pdf-tools/MergeTool";
import { OrganizeTool } from "@/features/pdf-tools/OrganizeTool";
import { PdfToImageTool } from "@/features/pdf-tools/PdfToImageTool";
import { PhotoBackgroundTool } from "@/features/photo-background/PhotoBackgroundTool";
import { SplitTool } from "@/features/pdf-tools/SplitTool";
import { getMessages, i18n } from "@/lib/i18n";
import type { Locale } from "@/lib/i18n/config";
import { type SearchParams, enumParam, positiveNumberParam } from "@/lib/search-params";
import { pageMetadata, toolMetadata } from "@/lib/seo";
import { localizeTool } from "@/lib/tools/localize";
import { GROUP_ICONS, TOOL_GROUPS, type ToolSlug, getTool, homeTiles, toolsByGroup } from "@/lib/tools/registry";
import { convertLandingText, CONVERT_LANDING_PAGES, findConvertLanding } from "@/lib/tools/conversions";
import { type SizeTool, findSizeLanding, sizeLandingText, sizeLandingsFor } from "@/lib/tools/size-landing-pages";

/**
 * Tool pages, shared by the English routes (app/tools/…) and the Hindi ones
 * (app/hi/tools/…). Each route file only picks the language.
 */
type Props = { locale: Locale; searchParams: SearchParams };
type SizeProps = { locale: Locale; params: Promise<{ size: string }> };

export const metadataFor = (slug: ToolSlug, locale: Locale): Metadata => toolMetadata(getTool(slug), locale);

export function toolsIndexMetadata(locale: Locale): Metadata {
  return pageMetadata({ ...getMessages(locale).seo.tools, path: "/tools", locale });
}

export function ToolsIndexPage({ locale }: { locale: Locale }) {
  const { t, href } = i18n(locale);
  const tiles = homeTiles();
  return (
    <>
      <PageHeader locale={locale} title={t.toolsPage.title} description={t.toolsPage.description} crumbs={[{ href: href("/"), label: t.common.home }]} />
      <div className="mx-auto max-w-6xl space-y-10 px-4 py-6 sm:px-6 sm:py-8">
        <div className="max-w-xl">
          <ToolSearch size="md" />
        </div>
        {/* Jump links to each group; the sections below have the same ids, so /tools#convert works from anywhere. */}
        <nav aria-label={t.menu.groupsLabel} className="flex flex-wrap gap-2">
          {TOOL_GROUPS.map((group) => (
            <a
              key={group}
              href={`#${group}`}
              className="inline-flex items-center gap-1.5 rounded-full border border-border bg-surface px-3 py-1 text-sm font-medium text-fg-muted hover:border-accent/50 hover:text-fg"
            >
              <Icon name={toolIconName(GROUP_ICONS[group])} className="h-4 w-4" />
              {t.groups[group].title}
            </a>
          ))}
        </nav>
        {TOOL_GROUPS.map((group, index) => {
          const tools = toolsByGroup(group, tiles);
          return (
            <section key={group} id={group} aria-labelledby={`${group}-heading`} className="scroll-mt-20 space-y-3">
              <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                <span aria-hidden="true" className="rounded-md bg-accent-soft px-2 py-0.5 font-mono text-sm font-semibold text-accent">
                  {String(index + 1).padStart(2, "0")}
                </span>
                <h2 id={`${group}-heading`} className="text-xl font-bold text-fg">
                  {t.groups[group].title}
                </h2>
                <span className="text-sm text-fg-subtle">{t.toolsPage.count(tools.length)}</span>
                <p className="w-full text-sm text-fg-muted">{t.groups[group].summary}</p>
              </div>
              <ul className="grid gap-3 md:grid-cols-2">
                {tools.map((tool) => (
                  <li key={tool.slug}>
                    <ToolCard tool={localizeTool(tool, t, locale)} />
                  </li>
                ))}
              </ul>
              {group === "convert" ? <ConvertLinks locale={locale} /> : null}
            </section>
          );
        })}
      </div>
    </>
  );
}

export async function CompressImagePage({ locale, searchParams }: Props) {
  const params = await searchParams;
  return (
    <ToolShell tool={getTool("compress-image")} locale={locale}>
      <SizeLinks tool="compress-image" locale={locale} />
      <CompressTool initialTarget={positiveNumberParam(params.target, 100_000)} initialUnit={enumParam(params.unit, ["KB", "MB"] as const)} />
    </ToolShell>
  );
}

export function CompressPdfPage({ locale }: { locale: Locale }) {
  return (
    <ToolShell tool={getTool("compress-pdf")} locale={locale}>
      <SizeLinks tool="compress-pdf" locale={locale} />
      <CompressPdfTool />
    </ToolShell>
  );
}

/** Size landing pages ("Compress PDF to 200 KB"). Only the listed sizes exist. */
export const sizeStaticParams = (tool: SizeTool) => sizeLandingsFor(tool).map((landing) => ({ size: landing.slug }));

export async function sizeMetadata(tool: SizeTool, { locale, params }: SizeProps): Promise<Metadata> {
  const landing = findSizeLanding(tool, (await params).size);
  if (!landing) return {};
  const text = sizeLandingText(landing, locale);
  return pageMetadata({ title: text.title, description: text.description, path: landing.path, locale });
}

export async function SizePage({ tool, locale, params }: SizeProps & { tool: SizeTool }) {
  const landing = findSizeLanding(tool, (await params).size);
  if (!landing) notFound();
  const text = sizeLandingText(landing, locale);
  return (
    <ToolShell tool={getTool(tool)} locale={locale} heading={text.heading} intro={text.intro} path={text.path} artTarget={landing.label}>
      <SizeLinks tool={tool} current={landing.slug} locale={locale} />
      {tool === "compress-image" ? (
        <CompressTool key={landing.slug} initialTarget={landing.kb >= 1000 ? landing.kb / 1000 : landing.kb} initialUnit={landing.kb >= 1000 ? "MB" : "KB"} />
      ) : (
        <CompressPdfTool key={landing.slug} initialTargetKB={landing.kb} />
      )}
    </ToolShell>
  );
}

export async function ConvertImagePage({ locale, searchParams }: Props) {
  const params = await searchParams;
  return (
    <ToolShell tool={getTool("convert-image")} locale={locale}>
      <ConvertLinks locale={locale} />
      <ConvertTool initialFormat={enumParam(params.to, ["jpeg", "png", "webp"] as const)} />
    </ToolShell>
  );
}

type ConvertProps = { locale: Locale; params: Promise<{ pair: string }> };

export const convertStaticParams = () => CONVERT_LANDING_PAGES.map((landing) => ({ pair: landing.slug }));

export async function convertMetadata({ locale, params }: ConvertProps): Promise<Metadata> {
  const landing = findConvertLanding((await params).pair);
  if (!landing) return {};
  const text = convertLandingText(landing, locale);
  return pageMetadata({ title: text.title, description: text.description, path: landing.path, locale });
}

/** "HEIC to JPG" and the like: Convert image with the target chosen. */
export async function ConvertPairPage({ locale, params }: ConvertProps) {
  const landing = findConvertLanding((await params).pair);
  if (!landing) notFound();
  const text = convertLandingText(landing, locale);
  return (
    <ToolShell tool={getTool("convert-image")} locale={locale} heading={text.heading} intro={text.intro} path={text.path}>
      <ConvertLinks locale={locale} current={landing.slug} />
      <ConvertTool key={landing.slug} initialFormat={landing.format} />
    </ToolShell>
  );
}

export function CropRotatePage({ locale }: { locale: Locale }) {
  return (
    <ToolShell tool={getTool("crop-rotate-image")} locale={locale}>
      <CropRotateTool />
    </ToolShell>
  );
}

export function ExtractPagesPage({ locale }: { locale: Locale }) {
  return (
    <ToolShell tool={getTool("extract-pdf-pages")} locale={locale}>
      <ExtractTool />
    </ToolShell>
  );
}

export function IdCardPage({ locale }: { locale: Locale }) {
  return (
    <ToolShell tool={getTool("id-card-front-back")} locale={locale}>
      <IdCardTool />
    </ToolShell>
  );
}

export function SignPdfPage({ locale }: { locale: Locale }) {
  return (
    <ToolShell tool={getTool("sign-pdf")} locale={locale}>
      <SignPdfTool />
    </ToolShell>
  );
}

export function CleanSignaturePage({ locale }: { locale: Locale }) {
  return (
    <ToolShell tool={getTool("clean-signature")} locale={locale}>
      <CleanSignatureTool />
    </ToolShell>
  );
}

export function PageNumbersPage({ locale }: { locale: Locale }) {
  return (
    <ToolShell tool={getTool("pdf-page-numbers")} locale={locale}>
      <PageNumbersTool />
    </ToolShell>
  );
}

export function RemoveDetailsPage({ locale }: { locale: Locale }) {
  return (
    <ToolShell tool={getTool("remove-metadata")} locale={locale}>
      <RemoveDetailsTool />
    </ToolShell>
  );
}

export function BatchCompressPage({ locale }: { locale: Locale }) {
  return (
    <ToolShell tool={getTool("batch-compress-images")} locale={locale}>
      <BatchCompressTool />
    </ToolShell>
  );
}

export function UnlockPdfPage({ locale }: { locale: Locale }) {
  return (
    <ToolShell tool={getTool("unlock-pdf")} locale={locale}>
      <UnlockPdfTool />
    </ToolShell>
  );
}

export function ProtectPdfPage({ locale }: { locale: Locale }) {
  return (
    <ToolShell tool={getTool("protect-pdf")} locale={locale}>
      <ProtectPdfTool />
    </ToolShell>
  );
}

export function PdfToTextPage({ locale }: { locale: Locale }) {
  return (
    <ToolShell tool={getTool("pdf-to-text")} locale={locale}>
      <PdfToTextTool />
    </ToolShell>
  );
}

export function ChangeDpiPage({ locale }: { locale: Locale }) {
  return (
    <ToolShell tool={getTool("change-dpi")} locale={locale}>
      <ChangeDpiTool />
    </ToolShell>
  );
}

export function SplitBySizePage({ locale }: { locale: Locale }) {
  return (
    <ToolShell tool={getTool("split-pdf-by-size")} locale={locale}>
      <SplitBySizeTool />
    </ToolShell>
  );
}

export function ResizePdfPage({ locale }: { locale: Locale }) {
  return (
    <ToolShell tool={getTool("resize-pdf")} locale={locale}>
      <ResizePdfTool />
    </ToolShell>
  );
}

export function BlackAndWhitePage({ locale }: { locale: Locale }) {
  return (
    <ToolShell tool={getTool("black-and-white")} locale={locale}>
      <BlackAndWhiteTool />
    </ToolShell>
  );
}

export function PassportSheetPage({ locale }: { locale: Locale }) {
  return (
    <ToolShell tool={getTool("passport-photo-sheet")} locale={locale}>
      <PassportSheetTool />
    </ToolShell>
  );
}

export function JoinPhotoSignaturePage({ locale }: { locale: Locale }) {
  return (
    <ToolShell tool={getTool("join-photo-signature")} locale={locale}>
      <JoinPhotoSignatureTool />
    </ToolShell>
  );
}

export function MaskPage({ locale }: { locale: Locale }) {
  return (
    <ToolShell tool={getTool("mask-aadhaar")} locale={locale}>
      <MaskTool />
    </ToolShell>
  );
}

export function FillPdfPage({ locale }: { locale: Locale }) {
  return (
    <ToolShell tool={getTool("fill-pdf")} locale={locale}>
      <FillPdfTool />
    </ToolShell>
  );
}

export function ScanToPdfPage({ locale }: { locale: Locale }) {
  return (
    <ToolShell tool={getTool("scan-to-pdf")} locale={locale}>
      <ScanTool />
    </ToolShell>
  );
}

export function ImageToTextPage({ locale }: { locale: Locale }) {
  return (
    <ToolShell tool={getTool("image-to-text")} locale={locale}>
      <ImageToTextTool />
    </ToolShell>
  );
}

export function WatermarkPage({ locale }: { locale: Locale }) {
  return (
    <ToolShell tool={getTool("watermark")} locale={locale}>
      <WatermarkTool />
    </ToolShell>
  );
}

export function ImagesToPdfPage({ locale }: { locale: Locale }) {
  return (
    <ToolShell tool={getTool("images-to-pdf")} locale={locale}>
      <ImagesToPdfTool />
    </ToolShell>
  );
}

export function MergePdfPage({ locale }: { locale: Locale }) {
  return (
    <ToolShell tool={getTool("merge-pdf")} locale={locale}>
      <MergeTool />
    </ToolShell>
  );
}

export function OrganizePdfPage({ locale }: { locale: Locale }) {
  return (
    <ToolShell tool={getTool("organize-pdf")} locale={locale}>
      <OrganizeTool />
    </ToolShell>
  );
}

export function PhotoBackgroundPage({ locale }: { locale: Locale }) {
  return (
    <ToolShell tool={getTool("photo-background")} locale={locale}>
      <PhotoBackgroundTool />
    </ToolShell>
  );
}

export function PdfToImagePage({ locale }: { locale: Locale }) {
  return (
    <ToolShell tool={getTool("pdf-to-image")} locale={locale}>
      <PdfToImageTool />
    </ToolShell>
  );
}

export function SplitPdfPage({ locale }: { locale: Locale }) {
  return (
    <ToolShell tool={getTool("split-pdf")} locale={locale}>
      <SplitTool />
    </ToolShell>
  );
}

export async function ResizeImagePage({ locale, searchParams }: Props) {
  const params = await searchParams;
  const width = positiveNumberParam(params.w, 10_000);
  const height = positiveNumberParam(params.h, 10_000);
  return (
    <ToolShell tool={getTool("resize-image")} locale={locale}>
      <ResizeTool initialWidth={width ? Math.round(width) : undefined} initialHeight={height ? Math.round(height) : undefined} />
    </ToolShell>
  );
}

export async function PhotoSignaturePage({ locale, searchParams }: Props) {
  const t = getMessages(locale);
  const params = await searchParams;
  const width = positiveNumberParam(params.w, 10_000);
  const height = positiveNumberParam(params.h, 10_000);
  const type = enumParam(params.type, DOCUMENT_TYPES) as DocumentType | undefined;
  const fromQuery = Boolean(width || height || params.min || params.max);
  const initial: Partial<DraftDocument>[] | undefined = fromQuery
    ? [
        {
          label: typeof params.label === "string" ? params.label.slice(0, 60) : type === "signature" ? t.custom.defaultSignature : t.custom.defaultPhoto,
          type: type ?? "photograph",
          minKB: positiveNumberParam(params.min, 100_000)?.toString() ?? "",
          maxKB: positiveNumberParam(params.max, 100_000)?.toString() ?? "",
          dimensions: width && height ? "exact" : "none",
          width: width ? String(Math.round(width)) : "",
          height: height ? String(Math.round(height)) : "",
        },
      ]
    : undefined;

  return (
    <ToolShell tool={getTool("photo-signature")} locale={locale}>
      <CustomPresetBuilder initial={initial} allowMultiple={false} handoffKey="photo-signature" />
    </ToolShell>
  );
}
