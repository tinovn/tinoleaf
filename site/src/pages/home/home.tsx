// Home (after canopy/Home.dc.html): what Tinoleaf is and its three differences, a resource next to the list it
// draws, features, live demos, quickstart. Comparison table and plugins are outside 0.1.0.
import { CopyButton, DuoIcon, IconTile, Note, StepCards, cx } from "@tino/ui";
import { ArrowRight } from "lucide-react";
import { ProductsPreview } from "../../blocks/preview-products";
import { LeafArt } from "../../brand";
import { CodeSample, LinkButton, LiveDemoCard, SiteFooter, SiteHeader } from "../../blocks/site-parts";
import { INSTALL, snippet } from "../../content/docs-data";
import { FEATURES, siteText } from "../../content/site-text";
import { useSiteEnv } from "../../env";

const SECTION = "px-[clamp(16px,4vw,40px)] py-[clamp(48px,7vw,80px)]";
const INNER = "w-full";
const H2 = "text-[clamp(28px,3.4vw,40px)] leading-[1.1] font-bold tracking-[-0.035em] text-balance";

/** The table of the Shop's product resource, from examples/shop. */
const TABLE = snippet("product-table");

export function SiteHome() {
  const { lang, href } = useSiteEnv();
  const s = siteText(lang);

  return (
    <div className="min-h-dvh bg-panel font-sans text-ink">
      <SiteHeader current="home" />
      <main>
        <section className={cx(SECTION, "bg-linear-to-b from-brand-50 to-panel")}>
          <div className={INNER}>
            <Note className="mb-6">{s.previewNotice}</Note>
            <div className="grid items-center gap-12 lg:grid-cols-[minmax(0,1.05fr)_minmax(0,1fr)]">
              <div className="min-w-0">
                <p className="inline-flex items-center gap-2 rounded-full bg-panel py-1 pr-3 pl-1 text-[13px] font-semibold text-ink-2 shadow-ctl">
                  <span className="rounded-full bg-selected px-2 py-0.5 text-[11.5px] text-on-selected tabular-nums">
                    v0.1.0
                  </span>
                  {s.badge}
                </p>
                <h1 className="mt-5 max-w-[16ch] text-[clamp(38px,5.4vw,64px)] leading-[1.02] font-extrabold tracking-[-0.045em] text-balance">
                  {s.h1}
                </h1>
                <p className="mt-5 max-w-[52ch] text-[clamp(16px,1.5vw,18px)] leading-relaxed text-ink-2">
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
                <div className="mt-5 flex w-full max-w-[72ch] items-center gap-3 rounded-[14px] bg-adm py-2 pr-2 pl-4">
                  <span className="sr-only">{s.install}</span>
                  <code className="min-w-0 flex-1 font-mono text-sm break-words text-code-ink">
                    <span aria-hidden="true" className="mr-2 text-neon">
                      $
                    </span>
                    {INSTALL}
                  </code>
                  <CopyButton text={INSTALL} label={s.copy} />
                </div>
              </div>
              <div className="min-w-0">
                <ProductsPreview />
              </div>
            </div>
          </div>
        </section>

        <section className={SECTION} aria-labelledby="tl-code">
          <div className={cx(INNER, "grid items-start gap-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]")}>
            <div className="min-w-0 lg:sticky lg:top-24">
              <h2 id="tl-code" className={H2}>
                {s.codeTitle}
              </h2>
              <p className="mt-4 max-w-[56ch] text-base leading-relaxed text-ink-2">{s.codeSub}</p>
            </div>
            <CodeSample code={TABLE.code} lang="rust" file={TABLE.file} />
          </div>
        </section>

        <section className={cx(SECTION, "bg-canvas")} aria-labelledby="tl-feat">
          <div className={INNER}>
            <h2 id="tl-feat" className={cx(H2, "max-w-[22ch]")}>
              {s.featTitle}
            </h2>
            <p className="mt-3 max-w-[60ch] text-base leading-relaxed text-ink-2">{s.featSub}</p>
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
            <h2 id="tl-demo" className={H2}>
              {s.demoTitle}
            </h2>
            <p className="mt-3 max-w-[60ch] text-base leading-relaxed text-ink-2">{s.demoSub}</p>
            <LiveDemoCard className="mt-6" />
          </div>
        </section>

        <section className={cx(SECTION, "bg-canvas")} aria-labelledby="tl-quick">
          <div className={INNER}>
            <h2 id="tl-quick" className={H2}>
              {s.quickTitle}
            </h2>
            <p className="mt-3 max-w-[60ch] text-base leading-relaxed text-ink-2">{s.quickSub}</p>
            <StepCards
              className="mt-8"
              columns={4}
              steps={s.steps.map(([title, cmd]) => ({
                key: title,
                title,
                description: <code className="font-mono text-[13px] break-words text-ink-2">{cmd}</code>,
              }))}
            />
            <div className="relative mt-10 flex flex-wrap items-center gap-6 overflow-hidden rounded-[28px] bg-adm p-[clamp(24px,4vw,48px)] text-code-ink">
              <div aria-hidden="true" className="pointer-events-none absolute -top-10 -right-16 size-80 max-sm:hidden">
                <LeafArt className="text-neon" />
              </div>
              <div className="relative min-w-0 flex-[1_1_360px]">
                <p className="text-[clamp(24px,3vw,34px)] leading-[1.1] font-bold tracking-[-0.03em]">
                  {s.ctaTitle}
                </p>
                <p className="mt-2.5 max-w-[72ch] text-base leading-relaxed text-adm-text">{s.ctaText}</p>
              </div>
              <div className="relative flex flex-wrap gap-3">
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
