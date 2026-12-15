// A Docs page (after canopy/Docs.dc.html): page list on the left (from 1024 px; narrower, a page picker), the
// article blocks, "on this page" on the right from 1280 px, previous and next page.
import { cx, FOCUS_RING, Note, SelectInput, useTinoLink } from "@tino/ui";
import { useEffect } from "react";
import { DocBlock, PagerLink } from "../../blocks/docs-blocks";
import { Rich, SiteFooter, SiteHeader } from "../../blocks/site-parts";
import { DOC_NAV, DOCS, type Block, type DocPage, type DocSlug } from "../../content/docs-data";
import { siteText } from "../../content/site-text";
import { useSiteEnv } from "../../env";

/** Scrolls to a heading of the page (without changing the URL). */
const scrollTo = (id: string) =>
  document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" });

export function SiteDocs({ slug }: { slug: string }) {
  const { lang, href } = useSiteEnv();
  const { Link, navigate } = useTinoLink();
  const s = siteText(lang);
  const index = Math.max(
    0,
    DOCS.findIndex((d) => d.slug === slug),
  );
  const page = DOCS[index] as DocPage;
  const prev = DOCS[index - 1];
  const next = DOCS[index + 1];
  const section = DOC_NAV.find((g) => g.items.includes(page.slug));
  const toc = page.blocks.filter((b): b is Extract<Block, { kind: "h2" }> => b.kind === "h2");
  // A new page starts at the top. Braces: newer browsers return a Promise from scrollTo, which React would
  // keep as the cleanup and call on the next page.
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [page.slug]);

  return (
    <div className="min-h-dvh bg-panel font-sans text-ink">
      <SiteHeader current="docs" />
      <div className="grid w-full gap-10 px-[clamp(16px,4vw,40px)] lg:grid-cols-[240px_minmax(0,1fr)] xl:grid-cols-[240px_minmax(0,1fr)_220px]">
        <nav
          aria-label={s.docsNav}
          className="sticky top-16 max-h-[calc(100dvh-64px)] overflow-y-auto border-r border-line py-8 pr-4 max-lg:hidden"
        >
          {DOC_NAV.map((g) => (
            <div key={g.title.en} className="mb-6">
              <p className="mb-2 px-2.5 text-[11.5px] font-bold tracking-[0.07em] text-ink-3 uppercase">
                {g.title[lang]}
              </p>
              <ul className="flex flex-col gap-0.5">
                {g.items.map((k) => {
                  const d = DOCS.find((x) => x.slug === k);
                  const on = k === page.slug;
                  return (
                    <li key={k}>
                      <Link
                        href={href.docs(k)}
                        aria-current={on ? "page" : undefined}
                        className={cx(
                          "block rounded-lg px-2.5 py-1.5 text-sm text-ink-2 hover:bg-panel-3 hover:text-ink",
                          on &&
                            "bg-brand-50 font-semibold text-brand-ink hover:bg-brand-50 hover:text-brand-ink",
                          FOCUS_RING,
                        )}
                      >
                        {d?.title[lang]}
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </nav>

        <main className="min-w-0 py-8 lg:py-10">
          <div className="min-w-0">
            <Note className="mb-5">{s.previewNotice}</Note>
            <label className="mb-6 block lg:hidden">
              <span className="mb-1.5 block text-[13px] font-semibold text-ink-3">{s.docsPick}</span>
              <SelectInput
                value={page.slug}
                onChange={(e) => navigate(href.docs(e.target.value as DocSlug))}
                options={DOC_NAV.flatMap((g) =>
                  g.items.map((k) => ({
                    value: k,
                    label: `${g.title[lang]} · ${DOCS.find((x) => x.slug === k)?.title[lang] ?? k}`,
                  })),
                )}
              />
            </label>
            {section && <p className="text-[13.5px] font-semibold text-brand-ink">{section.title[lang]}</p>}
            <h1 className="mt-1.5 text-[clamp(30px,4vw,40px)] leading-[1.08] font-extrabold tracking-[-0.035em]">
              {page.title[lang]}
            </h1>
            <p className="mt-3 max-w-[72ch] text-[17px] leading-relaxed text-ink-2">
              <Rich text={page.lead[lang]} />
            </p>
            <div className="mt-8 flex flex-col gap-5">
              {page.blocks.map((b, i) => (
                <DocBlock key={`${page.slug}-${i}`} block={b} />
              ))}
            </div>
            <nav
              aria-label={`${s.prev} / ${s.next}`}
              className="mt-12 grid grid-cols-2 gap-4 border-t border-line pt-6 max-sm:grid-cols-1"
            >
              {prev && <PagerLink href={href.docs(prev.slug)} label={s.prev} title={prev.title[lang]} />}
              {next && <PagerLink href={href.docs(next.slug)} label={s.next} title={next.title[lang]} end />}
            </nav>
          </div>
        </main>

        {toc.length > 0 ? (
          <aside aria-label={s.onThisPage} className="sticky top-16 self-start py-10 max-xl:hidden">
            <p className="text-[13px] font-semibold text-ink">{s.onThisPage}</p>
            <ul className="mt-3 flex flex-col border-l border-line">
              {toc.map((h) => (
                <li key={h.id}>
                  <Link
                    href={`${href.docs(page.slug)}#${h.id}`}
                    onClick={(e) => {
                      e.preventDefault();
                      scrollTo(h.id);
                    }}
                    className={cx(
                      "-ml-px block border-l border-transparent py-1.5 pl-3 text-[13.5px] text-ink-2 hover:border-ink-3 hover:text-ink",
                      FOCUS_RING,
                    )}
                  >
                    {h.text[lang]}
                  </Link>
                </li>
              ))}
            </ul>
          </aside>
        ) : (
          <span className="max-xl:hidden" />
        )}
      </div>
      <SiteFooter />
    </div>
  );
}
