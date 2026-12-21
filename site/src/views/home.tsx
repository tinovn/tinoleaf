"use client";
// Home page matching the site v2 design: announcement bar, 1280 px framed rails, sticky header, hero with typing
// install bar and floating leaf artwork, sticky left TOC, 4-group feature matrix, 6 code pairs, live typing preview,
// real panel screenshots, 4 framework stats, FAQ, dotted CTA, and four-column footer.
import { cx, FOCUS_RING, useTinoLink } from "@tino/ui";
import { HomeCodePairs } from "../blocks/home-code-pairs";
import { HomeFaq } from "../blocks/home-faq";
import { HomeHero } from "../blocks/home-hero";
import { HomeLiveTyping, HomeRealPanel } from "../blocks/home-live-demo";
import { HomeToc } from "../blocks/home-toc";
import { AnnouncementBar, SiteFooter, SiteHeader } from "../blocks/site-parts";
import { useServerStack } from "../blocks/stack-tabs";
import { homeContent, type HomeStat } from "../content/home-data";
import { useSiteEnv } from "../env";

function StatBar({ kind }: { kind: HomeStat["bar"] }) {
  if (kind === "split") {
    return (
      <div className="flex gap-1" aria-hidden="true">
        <span className="h-1 flex-1 rounded-[2px] bg-tl-ac" />
        <span className="h-1 flex-1 rounded-[2px] bg-tl-ac opacity-70" />
        <span className="h-1 flex-1 rounded-[2px] bg-tl-ac opacity-45" />
      </div>
    );
  }
  if (kind === "full") {
    return <div aria-hidden="true" className="h-1 rounded-[2px] bg-tl-ac" />;
  }
  if (kind === "partial") {
    return (
      <div aria-hidden="true" className="flex h-1 overflow-hidden rounded-[2px] bg-tl-line2">
        <span className="h-full w-[70%] bg-tl-ac" />
      </div>
    );
  }
  return <div aria-hidden="true" className="h-1 rounded-[2px] bg-tl-line2" />;
}

export function SiteHome() {
  const { lang, href } = useSiteEnv();
  const { Link } = useTinoLink();
  const [stack] = useServerStack();
  const c = homeContent(lang);

  return (
    <div className="min-h-dvh bg-tl-bg font-sans text-[15px] leading-[1.6] text-tl-ink">
      <AnnouncementBar />
      <div className="mx-auto max-w-[1280px] border-x border-tl-line">
        <SiteHeader current="home" framed />
        <main>
          <HomeHero content={c} />

          <div
            id="tinh-nang"
            className="scroll-mt-[69px] border-t border-tl-line sm:grid sm:grid-cols-[220px_minmax(0,1fr)]"
          >
            <HomeToc heading={c.tocHeading} ariaLabel={c.tocAria} items={c.toc} />
            <div className="min-w-0">
              <section
                id="co-san"
                className="scroll-mt-[69px] border-b border-tl-line px-10 pt-14 pb-10 max-sm:px-7 max-sm:pt-10 max-sm:pb-8"
              >
                <h2 className="max-w-[900px] text-[clamp(26px,2.6vw,34px)] leading-[1.25] font-semibold tracking-[-0.025em] text-tl-ink">
                  {c.builtInLead} <span className="text-tl-dim">{c.builtInMuted}</span>
                </h2>
              </section>

              <div className="border-b border-tl-line">
                {c.featureGroups.map((group, idx) => (
                  <div
                    key={group.group}
                    className={cx(
                      "grid grid-cols-1 gap-7 px-10 py-8 max-sm:px-7 sm:grid-cols-2 lg:grid-cols-4",
                      idx < c.featureGroups.length - 1 && "border-b border-tl-line",
                    )}
                  >
                    <p className="text-[14px] text-tl-dim">{group.group}</p>
                    {group.items.map((item) => (
                      <div key={item.title}>
                        <p className="font-semibold text-tl-ink">{item.title}</p>
                        <p className="mt-1 text-[14px] text-tl-muted">{item.body}</p>
                      </div>
                    ))}
                  </div>
                ))}
              </div>

              <HomeCodePairs content={c} />
              <HomeLiveTyping content={c} />
              <HomeRealPanel content={c} />

              <section id="hai-ban" className="scroll-mt-[69px] px-10 pt-16 pb-0 max-sm:px-7 max-sm:pt-12">
                <h2 className="text-[clamp(26px,2.6vw,34px)] font-semibold tracking-[-0.025em] text-tl-ink">
                  {c.twoFrameworksLead} <span className="text-tl-dim">{c.twoFrameworksMuted}</span>
                </h2>
                <p className="mt-3 max-w-[640px] text-tl-muted">{c.twoFrameworksBody}</p>
              </section>

              <div className="mt-9 grid grid-cols-1 border-y border-tl-line sm:grid-cols-2 lg:grid-cols-4">
                {c.stats.map((stat, idx) => (
                  <div
                    key={stat.label}
                    className={cx(
                      "px-10 py-7 max-sm:px-7",
                      idx < c.stats.length - 1 && "border-b border-tl-line lg:border-b-0",
                      idx % 2 === 0 && "sm:border-r sm:border-tl-line",
                      idx < c.stats.length - 1 && "lg:border-r lg:border-tl-line",
                      idx >= 2 && "sm:border-b-0",
                    )}
                  >
                    <p className="text-[44px] leading-tight font-semibold tracking-[-0.03em] text-tl-ink tabular-nums">
                      {stat.value}
                    </p>
                    <p className="mt-0.5 mb-3.5 text-[14px] text-tl-muted">{stat.label}</p>
                    <StatBar kind={stat.bar} />
                  </div>
                ))}
              </div>

              <HomeFaq title={c.faqTitle} items={c.faqs} />

              <section className="relative overflow-hidden px-10 py-[88px] max-sm:px-7 max-sm:py-16">
                <div aria-hidden="true" className="tl-dots pointer-events-none absolute inset-0" />
                <div className="relative">
                  <h2 className="text-[clamp(28px,3vw,40px)] leading-[1.15] font-semibold tracking-[-0.03em] text-tl-ink">
                    {c.ctaTitle}
                  </h2>
                  <p className="mt-3 mb-7 max-w-[560px] text-tl-muted">{c.ctaBody}</p>
                  <div className="flex flex-wrap gap-3">
                    <Link
                      href={href.docs("getting-started/quickstart", lang, stack)}
                      className={cx(
                        "inline-flex min-h-11 items-center rounded-[9px] bg-tl-btn px-[18px] font-semibold text-tl-btn-ink transition-opacity hover:opacity-90",
                        FOCUS_RING,
                      )}
                    >
                      {c.ctaPrimary}
                    </Link>
                    <Link
                      href={href.docs("", lang, stack)}
                      className={cx(
                        "inline-flex min-h-11 items-center rounded-[9px] border border-tl-line2 px-[18px] text-tl-ink transition-colors hover:border-tl-ac hover:text-tl-ac",
                        FOCUS_RING,
                      )}
                    >
                      {c.ctaSecondary}
                    </Link>
                  </div>
                </div>
              </section>
            </div>
          </div>
        </main>
        <SiteFooter framed />
      </div>
    </div>
  );
}
