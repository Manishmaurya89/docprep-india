import type { Metadata } from "next";
import Link from "next/link";
import { HeroArt } from "@/components/illustrations/HeroArt";
import { PrivacyFlow } from "@/components/illustrations/PrivacyFlow";
import { ChooseArt, DownloadArt, PrepareArt } from "@/components/illustrations/StepArt";
import { ToolArt } from "@/components/illustrations/ToolArt";
import { type UseCase, UseCaseArt } from "@/components/illustrations/UseCaseArt";
import { CATEGORY_TONE } from "@/components/layout/category-tone";
import { MyToolsRow } from "@/components/layout/MyTools";
import { QuickStart } from "@/components/layout/QuickStart";
import { ToolGrid } from "@/components/layout/ToolGrid";
import { TrustStrip } from "@/components/layout/TrustStrip";
import { cn } from "@/components/ui/cn";
import { ExternalLink } from "@/components/ui/ExternalLink";
import { Icon } from "@/components/ui/icons";
import { getMessages, i18n } from "@/lib/i18n";
import type { Locale } from "@/lib/i18n/config";
import { pageMetadata } from "@/lib/seo";
import { siteConfig } from "@/lib/site-config";
import { localizeTool } from "@/lib/tools/localize";
import { groupTitles } from "@/lib/tools/localize";
import { type ToolDefinition, homeTiles } from "@/lib/tools/registry";

/** Tools marked "New" on their tile. */
const NEW_TOOLS = new Set(["image-to-text", "scan-to-pdf", "fill-pdf", "mask-aadhaar", "join-photo-signature", "passport-photo-sheet", "black-and-white", "resize-pdf", "split-pdf-by-size", "change-dpi"]);

function ToolTile({ tool, newLabel }: { tool: ToolDefinition; newLabel: string }) {
  return (
    <Link href={tool.href} className="lift group relative flex h-full flex-col gap-2.5 rounded-xl border border-border bg-surface p-2.5 hover:border-accent/50 sm:p-3">
      {/* The picture sits on its category's colour: mint for photos, coral for PDFs. */}
      <span className={cn("flex items-center rounded-lg px-2.5 py-2", CATEGORY_TONE[tool.category].soft)}>
        <ToolArt icon={tool.icon} className="h-14 w-auto sm:h-16" />
      </span>
      <span className="px-0.5 leading-snug font-semibold text-fg group-hover:text-accent">{tool.title}</span>
      <span className="hidden px-0.5 text-sm text-fg-muted sm:block">{tool.summary}</span>
      {/* After the title in reading order (so the link reads "Change photo background … New"), shown in the corner. */}
      {NEW_TOOLS.has(tool.slug) ? (
        <span className="absolute top-2.5 right-2.5 rounded-full bg-success-soft px-2 py-0.5 text-xs font-semibold text-success">{newLabel}</span>
      ) : null}
    </Link>
  );
}

/** Who the tools are for. Links go to general tools; no organisation's limits are claimed here. Labels come from `home.useCases[id].links`, in order. */
const USE_CASES: { id: UseCase; links: string[] }[] = [
  { id: "exams", links: ["/tools/photo-signature", "/tools/compress-image"] },
  { id: "banking", links: ["/tools/photo-signature", "/tools/images-to-pdf", "/tools/compress-pdf"] },
  { id: "passport", links: ["/tools/photo-signature", "/tools/compress-image"] },
  { id: "admissions", links: ["/tools/merge-pdf", "/tools/compress-pdf"] },
  { id: "insurance", links: ["/tools/images-to-pdf", "/tools/merge-pdf"] },
  { id: "office", links: ["/tools/split-pdf", "/tools/organize-pdf", "/tools/convert-image"] },
];

/** `text` with its `mark` part shown under a highlighter stroke. */
function MarkedHeading({ text, mark }: { text: string; mark: string }) {
  const at = text.indexOf(mark);
  if (!mark || at === -1) return text;
  return (
    <>
      {text.slice(0, at)}
      <span className="marker">{mark}</span>
      {text.slice(at + mark.length)}
    </>
  );
}

const STEPS = [
  { id: "choose", art: <ChooseArt /> },
  { id: "prepare", art: <PrepareArt /> },
  { id: "download", art: <DownloadArt /> },
] as const;

export function homeMetadata(locale: Locale): Metadata {
  const t = getMessages(locale);
  const title = t.seo.home(siteConfig.name);
  return { ...pageMetadata({ title, description: t.site.description, path: "/", locale }), title: { absolute: title } };
}

export function HomePage({ locale }: { locale: Locale }) {
  const { t, href } = i18n(locale);
  const h = t.home;
  const tiles = homeTiles().map((tool) => ({
    id: tool.slug,
    group: tool.group,
    tile: <ToolTile tool={localizeTool(tool, t, locale)} newLabel={h.newBadge} />,
  }));
  return (
    <div>
      {/* The tools come first: open the page, pick a tool, start editing. */}
      <section aria-labelledby="home-heading" className="mx-auto max-w-6xl px-4 pt-6 pb-10 sm:px-6 sm:pt-8 lg:pt-12">
        <div className="mx-auto max-w-3xl space-y-4 text-center">
          <p className="inline-flex items-center gap-2 rounded-full bg-success-soft px-3 py-1 text-sm font-medium text-success">
            <Icon name="shield" className="h-4 w-4" />
            {h.badge}
          </p>
          <h1 id="home-heading" className="text-[2rem] leading-[1.12] font-bold tracking-tight text-fg sm:text-5xl">
            <MarkedHeading text={h.heading} mark={h.headingMark} />
          </h1>
          <p className="mx-auto max-w-2xl text-base text-fg-muted sm:text-lg">{h.intro}</p>
          <QuickStart />
          <MyToolsRow />
        </div>
        <div className="mt-6 sm:mt-8">
          <ToolGrid items={tiles} labels={{ filter: h.toolFilter, all: t.layout.nav.tools, groups: groupTitles(t) }} />
        </div>
      </section>

      <TrustStrip locale={locale} />

      <div className="mx-auto max-w-6xl space-y-16 px-4 py-12 sm:px-6">
        <section aria-labelledby="how-it-works" className="scroll-scope space-y-6">
          <h2 id="how-it-works" className="text-xl font-semibold text-fg">
            {h.howTitle}
          </h2>
          <ol className="grid gap-6 md:grid-cols-3">
            {STEPS.map((step, i) => (
              <li key={step.id} className="scroll-rise rounded-xl border border-border bg-surface p-5 text-center">
                <div className="mx-auto max-w-[12rem]">{step.art}</div>
                <p className="mt-3 text-sm font-semibold text-accent">{h.step(i + 1)}</p>
                <h3 className="mt-1 font-semibold text-fg">{h.steps[step.id].title}</h3>
                <p className="mt-1 text-sm text-fg-muted">{h.steps[step.id].text}</p>
              </li>
            ))}
          </ol>
        </section>

        <section aria-labelledby="privacy-summary" className="space-y-6">
          <div className="max-w-2xl">
            <h2 id="privacy-summary" className="text-xl font-semibold text-fg">
              {h.privacyTitle}
            </h2>
            <p className="mt-1 text-fg-muted">{h.privacyText}</p>
          </div>
          <PrivacyFlow locale={locale} />
          <div className="space-y-2 text-center text-sm">
            <p>
              <Link href={href("/privacy")} className="font-medium text-accent hover:underline">
                {h.privacyLink}
              </Link>
            </p>
            <p>
              <ExternalLink href={siteConfig.sourceUrl} newTabLabel={t.layout.newTab} className="font-medium text-accent hover:underline">
                {h.sourceLink}
              </ExternalLink>
            </p>
          </div>
        </section>

        <section aria-labelledby="use-cases" className="scroll-scope space-y-5">
          <div className="grid items-center gap-6 lg:grid-cols-[1fr_20rem]">
            <div className="max-w-2xl">
              <h2 id="use-cases" className="text-xl font-semibold text-fg">
                {h.useCasesTitle}
              </h2>
              <p className="mt-1 text-fg-muted">{h.useCasesText}</p>
            </div>
            <HeroArt locale={locale} className="mx-auto h-auto w-full max-w-[18rem] lg:max-w-none" />
          </div>
          <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {USE_CASES.map((useCase) => {
              const text = h.useCases[useCase.id];
              return (
                <li key={useCase.id} id={`use-${useCase.id}`} className="scroll-rise scroll-mt-24">
                  <div className="flex h-full flex-col gap-3 rounded-xl border border-border bg-surface p-4">
                    <div className="flex items-center gap-4">
                      <UseCaseArt useCase={useCase.id} className="h-16 w-24 shrink-0" />
                      <h3 className="font-semibold text-fg">{text.title}</h3>
                    </div>
                    <p className="text-sm text-fg-muted">{text.text}</p>
                    <div className="mt-auto flex flex-wrap gap-2">
                      {useCase.links.map((path, index) => (
                        <Link
                          key={path}
                          href={href(path)}
                          className="inline-flex items-center gap-1 rounded-md bg-accent-soft px-2.5 py-1 text-sm font-medium text-accent hover:bg-accent hover:text-accent-fg"
                        >
                          {text.links[index]}
                          <Icon name="arrowRight" className="h-3.5 w-3.5" />
                        </Link>
                      ))}
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      </div>
    </div>
  );
}
