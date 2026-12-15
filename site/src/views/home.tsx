"use client";
// Home: full-width layout (Rule 6) with balanced columns across 1920/1440/390, equal Rust and Go coverage
// synced via `tinoleaf:stack`, static HTML holding both stacks with `hidden` on the inactive one.
import { CopyButton, DuoIcon, IconTile, Note, StepCards, cx } from "@tino/ui";
import { ArrowRight } from "lucide-react";
import { ProductsPreview } from "../blocks/preview-products";
import { CodeSample, LinkButton, LiveDemoCard, SiteFooter, SiteHeader } from "../blocks/site-parts";
import { StackSwitch, useServerStack } from "../blocks/stack-tabs";
import { LeafArt } from "../brand";
import { GO_INSTALL, INSTALL, goSnippet, snippet } from "../content/docs-data";
import { FEATURES, siteText } from "../content/site-text";
import { useSiteEnv } from "../env";

const SECTION = "px-[clamp(16px,4vw,40px)] py-[clamp(48px,6vw,80px)]";
const INNER = "w-full";
const H2 = "text-[clamp(28px,3.2vw,40px)] leading-[1.1] font-bold tracking-[-0.035em] text-balance";

/** The product table of the Shop sample apps, extracted from examples/shop and go/examples/shop. */
const RUST_TABLE = snippet("product-table");
const GO_TABLE = goSnippet("product-table");

const CODE_POINT_ICONS = ["layers", "filter", "bars", "lock"] as const;
const CODE_POINT_HUES = ["green", "blue", "amber", "red"] as const;

export function SiteHome() {
  const { lang, href } = useSiteEnv();
  const [stack] = useServerStack();
  const s = siteText(lang);
  const isRust = stack === "rust";

  return (
    <div className="min-h-dvh bg-panel font-sans text-ink">
      <SiteHeader current="home" />
      <main>
        <section className={cx(SECTION, "bg-linear-to-b from-brand-50 to-panel")}>
          <div className={INNER}>
            <Note className="mb-6">{s.previewNotice}</Note>
            <div className="grid items-center gap-10 xl:gap-14 lg:grid-cols-2">
              <div className="min-w-0">
                <p className="inline-flex items-center gap-2 rounded-full bg-panel py-1 pr-3 pl-1 text-[13px] font-semibold text-ink-2 shadow-ctl">
                  <span className="rounded-full bg-selected px-2 py-0.5 text-[11.5px] text-on-selected tabular-nums">
                    v0.1.0
                  </span>
                  {s.badge}
                </p>
                <h1 className="mt-5 text-[clamp(34px,3.6vw,56px)] leading-[1.06] font-extrabold tracking-[-0.04em] text-balance">
                  {s.h1}
                </h1>
                <p className="mt-5 max-w-[68ch] text-[clamp(16px,1.25vw,18px)] leading-relaxed text-ink-2">
                  {s.sub}
                </p>
                <ul aria-label={s.diffLabel} className="mt-5 flex flex-wrap gap-2">
                  {s.diffs.map((d) => (
                    <li
                      key={d}
                      className="inline-flex items-center gap-2 rounded-full bg-panel px-3 py-1.5 text-[13.5px] font-medium text-ink shadow-ctl"
                    >
                      <DuoIcon name="check" className="size-4 text-brand-ink" />
                      {d}
                    </li>
                  ))}
                </ul>
                <div className="mt-7 flex flex-wrap gap-3">
                  <LinkButton
                    href={href.docs("installation")}
                    size="lg"
                    icon={<ArrowRight aria-hidden="true" className="size-[18px]" strokeWidth={2.2} />}
                  >
                    {s.start}
                  </LinkButton>
                  <LinkButton
                    href={href.docs("quickstart")}
                    kind="secondary"
                    size="lg"
                    icon={<DuoIcon name="grid" className="size-5 text-brand-ink" />}
                  >
                    {s.navQuick}
                  </LinkButton>
                </div>
                <div className="mt-6 w-full space-y-2.5" data-stack-section="hero">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <span className="text-[13px] font-semibold text-ink-2">{s.install}</span>
                    <StackSwitch />
                  </div>
                  <div
                    data-stack-panel="rust"
                    hidden={!isRust}
                    className={
                      isRust
                        ? "flex w-full items-center gap-3 rounded-[14px] bg-adm py-2.5 pr-2.5 pl-4"
                        : "hidden"
                    }
                  >
                    <span className="sr-only">{s.installRust}</span>
                    <code className="min-w-0 flex-1 font-mono text-sm [overflow-wrap:anywhere] text-code-ink">
                      <span aria-hidden="true" className="mr-2 text-neon">
                        $
                      </span>
                      {INSTALL}
                    </code>
                    <CopyButton text={INSTALL} label={s.copy} />
                  </div>
                  <div
                    data-stack-panel="go"
                    hidden={isRust}
                    className={
                      !isRust
                        ? "flex w-full items-center gap-3 rounded-[14px] bg-adm py-2.5 pr-2.5 pl-4"
                        : "hidden"
                    }
                  >
                    <span className="sr-only">{s.installGo}</span>
                    <code className="min-w-0 flex-1 font-mono text-sm [overflow-wrap:anywhere] text-code-ink">
                      <span aria-hidden="true" className="mr-2 text-neon">
                        $
                      </span>
                      {GO_INSTALL}
                    </code>
                    <CopyButton text={GO_INSTALL} label={s.copy} />
                  </div>
                </div>
              </div>
              <div className="min-w-0">
                <ProductsPreview />
              </div>
            </div>
          </div>
        </section>

        <section className={SECTION} aria-labelledby="tl-code" data-stack-section="code">
          <div className={cx(INNER, "grid items-start gap-10 xl:gap-14 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)]")}>
            <div className="min-w-0 lg:sticky lg:top-24">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 id="tl-code" className={H2}>
                  {s.codeTitle}
                </h2>
              </div>
              <p className="mt-4 max-w-[68ch] text-base leading-relaxed text-ink-2">{s.codeSub}</p>
              <div className="mt-5">
                <StackSwitch />
              </div>
              <ul className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2">
                {s.codePoints.map(([title, desc], i) => (
                  <li key={title} className="flex items-start gap-3 rounded-card bg-panel-2 p-4">
                    <IconTile
                      icon={CODE_POINT_ICONS[i] ?? "layers"}
                      hue={CODE_POINT_HUES[i] ?? "green"}
                      size={36}
                    />
                    <div className="min-w-0 flex-1">
                      <h3 className="text-[14.5px] leading-snug font-semibold text-ink">{title}</h3>
                      <p className="mt-1 text-[13.5px] leading-relaxed text-ink-3">{desc}</p>
                    </div>
                  </li>
                ))}
              </ul>
            </div>
            <div className="min-w-0">
              <div data-stack-panel="rust" hidden={!isRust} className={isRust ? "min-w-0" : "hidden"}>
                <CodeSample collapsible code={RUST_TABLE.code} lang="rust" file={RUST_TABLE.file} />
              </div>
              <div data-stack-panel="go" hidden={isRust} className={!isRust ? "min-w-0" : "hidden"}>
                <CodeSample collapsible code={GO_TABLE.code} lang="go" file={GO_TABLE.file} />
              </div>
            </div>
          </div>
        </section>

        <section className={cx(SECTION, "bg-canvas")} aria-labelledby="tl-feat">
          <div className={INNER}>
            <div className="grid gap-4 lg:grid-cols-2 lg:items-end lg:gap-10">
              <h2 id="tl-feat" className={H2}>
                {s.featTitle}
              </h2>
              <p className="max-w-[72ch] text-base leading-relaxed text-ink-2">{s.featSub}</p>
            </div>
            <ul className="mt-8 grid grid-cols-3 items-stretch gap-5 max-lg:grid-cols-2 max-md:grid-cols-1">
              {FEATURES.map((f) => (
                <li key={f.icon} className="flex flex-col rounded-card bg-panel p-5 shadow-card max-sm:p-4">
                  <IconTile icon={f.icon} hue={f.hue} size={42} />
                  <h3 className="mt-4 text-[15px] font-semibold">{f[lang][0]}</h3>
                  <p className="mt-1 max-w-[72ch] text-sm leading-relaxed text-ink-3">{f[lang][1]}</p>
                </li>
              ))}
            </ul>
          </div>
        </section>

        <section className={SECTION} aria-labelledby="tl-demo">
          <div className={INNER}>
            <div className="grid gap-4 lg:grid-cols-2 lg:items-end lg:gap-10">
              <h2 id="tl-demo" className={H2}>
                {s.demoTitle}
              </h2>
              <p className="max-w-[72ch] text-base leading-relaxed text-ink-2">{s.demoSub}</p>
            </div>
            <LiveDemoCard className="mt-8" />
          </div>
        </section>

        <section className={cx(SECTION, "bg-canvas")} aria-labelledby="tl-quick" data-stack-section="quick">
          <div className={INNER}>
            <div className="grid gap-4 lg:grid-cols-2 lg:items-end lg:gap-10">
              <h2 id="tl-quick" className={H2}>
                {s.quickTitle}
              </h2>
              <div className="flex items-end justify-between gap-4 max-sm:flex-col max-sm:items-start">
                <p className="min-w-0 flex-1 max-w-[72ch] text-base leading-relaxed text-ink-2">{s.quickSub}</p>
                <StackSwitch className="shrink-0" />
              </div>
            </div>
            <div data-stack-panel="rust" hidden={!isRust} className={isRust ? "mt-8" : "hidden"}>
              <StepCards
                columns={4}
                steps={s.steps.map(([title, cmd]) => ({
                  key: title,
                  title,
                  description: <code className="font-mono text-[13px] [overflow-wrap:anywhere] text-ink-2">{cmd}</code>,
                }))}
              />
            </div>
            <div data-stack-panel="go" hidden={isRust} className={!isRust ? "mt-8" : "hidden"}>
              <StepCards
                columns={4}
                steps={s.goSteps.map(([title, cmd]) => ({
                  key: title,
                  title,
                  description: <code className="font-mono text-[13px] [overflow-wrap:anywhere] text-ink-2">{cmd}</code>,
                }))}
              />
            </div>
            <div className="relative mt-10 flex flex-wrap items-center gap-6 overflow-hidden rounded-[28px] bg-adm p-[clamp(24px,4vw,48px)] text-code-ink">
              <div aria-hidden="true" className="pointer-events-none absolute -top-10 -right-16 size-80 max-sm:hidden">
                <LeafArt className="text-neon" />
              </div>
              <div className="relative min-w-0 flex-[1_1_480px]">
                <p className="text-[clamp(24px,3vw,34px)] leading-[1.1] font-bold tracking-[-0.03em]">
                  {s.ctaTitle}
                </p>
                <p className="mt-2.5 max-w-[72ch] text-base leading-relaxed text-adm-text">{s.ctaText}</p>
              </div>
              <div className="relative flex shrink-0 flex-wrap gap-3">
                <LinkButton href={href.docs("quickstart")} size="lg">
                  {s.quickTitle}
                </LinkButton>
                <LinkButton href={href.docs()} kind="secondary" size="lg">
                  {s.ctaRead}
                </LinkButton>
              </div>
            </div>
          </div>
        </section>
      </main>
      <SiteFooter />
    </div>
  );
}
