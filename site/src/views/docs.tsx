// Server-rendered Documentation layout:
// loads Markdown AST at build time, renders static pre-highlighted blocks, "On this page" TOC, and prev/next cards,
// hydrating only lightweight interactive controls (Edition/Version pickers, collapsible nav, Copy Markdown, Cmd+K search).
import { notFound } from "next/navigation";
import { DocsArticleActions } from "../blocks/docs-article-actions";
import { DocBlock, PagerLink } from "../blocks/docs-blocks";
import { DocsSearchModal } from "../blocks/docs-search";
import { DocsMobileBar, DocsSidebar } from "../blocks/docs-sidebar";
import { Rich, SiteFooter, SiteHeader } from "../blocks/site-parts";
import { siteText } from "../content/site-text";
import type { Lang } from "../i18n";
import { getDocNavTree, getDocPage, getEditionSlugs } from "../lib/docs-loader";
import type { DocEdition } from "../lib/docs-types";
import { docMarkdownPath, docPath } from "../lib/routes";

export function SiteDocs({ lang, edition, slug }: { lang: Lang; edition: DocEdition; slug: string }) {
  const page = getDocPage(edition, lang, slug);
  if (!page) {
    notFound();
  }

  const tree = getDocNavTree(edition, lang);
  const editionSlugs: Record<DocEdition, readonly string[]> = {
    rust: getEditionSlugs("rust"),
    go: getEditionSlugs("go"),
    php: getEditionSlugs("php"),
  };
  const s = siteText(lang);

  const flatIndex = tree.flatOrder.findIndex((item) => item.slug === page.slug);
  const prev = flatIndex > 0 ? tree.flatOrder[flatIndex - 1] : undefined;
  const next = flatIndex >= 0 && flatIndex < tree.flatOrder.length - 1 ? tree.flatOrder[flatIndex + 1] : undefined;

  const pageHref = docPath(page.slug, lang, edition);
  const mdHref = docMarkdownPath(page.slug, lang, edition);
  const editionBadge =
    edition === "php"
      ? `PHP · ${s.editionPhpSub}`
      : edition === "go"
        ? `Go · ${s.editionGoSub}`
        : `Rust · ${s.editionRustSub}`;

  return (
    <div className="min-h-dvh bg-tl-bg font-sans text-tl-ink">
      <SiteHeader current="docs" edition={edition} />
      <DocsSearchModal lang={lang} edition={edition} />

      <div className="grid w-full gap-10 px-[clamp(16px,4vw,40px)] lg:grid-cols-[268px_minmax(0,1fr)] xl:grid-cols-[268px_minmax(0,1fr)_228px]">
        <DocsSidebar
          lang={lang}
          edition={edition}
          currentSlug={page.slug}
          tree={tree}
          editionSlugs={editionSlugs}
        />

        <main className="min-w-0 py-8 lg:py-10">
          <DocsMobileBar
            lang={lang}
            edition={edition}
            currentSlug={page.slug}
            tree={tree}
            editionSlugs={editionSlugs}
          />

          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2 text-[13px] font-semibold">
              {page.sectionTitle && <span className="text-tl-ac">{page.sectionTitle}</span>}
              {page.sectionTitle && <span className="text-tl-dim">/</span>}
              <span className="text-tl-dim">{editionBadge}</span>
            </div>

            <h1 className="mt-1.5 text-[clamp(28px,3.6vw,38px)] leading-[1.12] font-extrabold tracking-[-0.03em] text-tl-ink">
              {page.title}
            </h1>

            <p className="mt-3 max-w-[74ch] text-[16.5px] leading-relaxed text-ink-2">
              <Rich text={page.description} />
            </p>

            <DocsArticleActions mdHref={mdHref} lang={lang} />

            <div className="mt-8 flex min-w-0 flex-col gap-5 border-t border-tl-line pt-8">
              {page.blocks.map((block, idx) => (
                <DocBlock key={`${page.slug}-${idx}`} block={block} edition={edition} />
              ))}
            </div>

            <nav
              aria-label={`${s.prev} / ${s.next}`}
              className="mt-12 grid grid-cols-2 gap-4 border-t border-tl-line pt-6 max-sm:grid-cols-1"
            >
              {prev && <PagerLink href={docPath(prev.slug, lang, edition)} label={s.prev} title={prev.title} />}
              {next && <PagerLink href={docPath(next.slug, lang, edition)} label={s.next} title={next.title} end />}
            </nav>
          </div>
        </main>

        {page.headings.length > 0 ? (
          <aside
            aria-label={s.onThisPage}
            className="sticky top-[69px] max-h-[calc(100dvh-69px)] self-start overflow-y-auto py-10 max-xl:hidden"
          >
            <p className="text-[13px] font-semibold text-ink">{s.onThisPage}</p>
            <ul className="mt-3 flex flex-col border-l border-line">
              {page.headings.map((heading) => (
                <li key={heading.id}>
                  <a
                    href={`${pageHref}#${heading.id}`}
                    className={`-ml-px block border-l border-transparent py-1.5 text-ink-2 transition-colors hover:border-tl-ac hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus ${
                      heading.level === 3 ? "pl-6 text-[13px]" : "pl-3 text-[13.5px]"
                    }`}
                  >
                    {heading.text.replaceAll("`", "")}
                  </a>
                </li>
              ))}
            </ul>
          </aside>
        ) : (
          <span className="max-xl:hidden" />
        )}
      </div>

      <SiteFooter edition={edition} />
    </div>
  );
}
