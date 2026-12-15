"use client";
// Left documentation sidebar (desktop >= 1024 px) and collapsible mobile menu (< 1024 px):
// Search trigger (Cmd+K), Edition & Version pickers, Introduction link, and keyboard-accessible collapsible sections.
import { cx, FOCUS_RING, useTinoLink } from "@tino/ui";
import { ChevronDown, Menu, X } from "lucide-react";
import { useEffect, useId, useState } from "react";
import { siteText } from "../content/site-text";
import type { Lang } from "../i18n";
import type { DocEdition, DocNavTree } from "../lib/docs-types";
import { docPath } from "../lib/routes";
import { DocsEditionAndVersionPickers } from "./docs-pickers";
import { DocsSearchButton } from "./docs-search";

export interface DocsNavProps {
  lang: Lang;
  edition: DocEdition;
  currentSlug: string;
  tree: DocNavTree;
  otherEditionSlugs: readonly string[];
}

function buildInitialOpenMap(currentSlug: string): Record<string, boolean> {
  const activeSection = currentSlug ? (currentSlug.split("/")[0] ?? "") : "";
  if (activeSection) {
    return { [activeSection]: true };
  }
  return { "getting-started": true, resources: true };
}

function CollapsibleNavSections({
  lang,
  edition,
  currentSlug,
  tree,
  idPrefix,
  onNavigate,
}: {
  lang: Lang;
  edition: DocEdition;
  currentSlug: string;
  tree: DocNavTree;
  idPrefix: string;
  onNavigate?: () => void;
}) {
  const { Link } = useTinoLink();
  const activeSection = currentSlug ? (currentSlug.split("/")[0] ?? "") : "";
  const [openMap, setOpenMap] = useState<Record<string, boolean>>(() => buildInitialOpenMap(currentSlug));

  useEffect(() => {
    if (!activeSection) {
      return;
    }
    setOpenMap((prev) => (prev[activeSection] ? prev : { ...prev, [activeSection]: true }));
  }, [activeSection]);

  const introActive = currentSlug === "";

  return (
    <div className="flex flex-col gap-1">
      <Link
        href={docPath("", lang, edition)}
        aria-current={introActive ? "page" : undefined}
        onClick={onNavigate}
        className={cx(
          "flex min-h-10 items-center rounded-lg px-2.5 py-2 text-[13.5px] transition-colors",
          introActive
            ? "bg-tl-sel font-semibold text-tl-ac"
            : "font-medium text-tl-muted hover:bg-panel-3 hover:text-tl-ink",
          FOCUS_RING,
        )}
      >
        {tree.intro.navTitle}
      </Link>

      {tree.sections.map((section) => {
        const isOpen = Boolean(openMap[section.id]);
        const isCurrentSection = activeSection === section.id;
        const panelId = `${idPrefix}-sec-${section.id}`;
        return (
          <div key={section.id} className="flex flex-col">
            <button
              type="button"
              data-docs-section-toggle={section.id}
              aria-expanded={isOpen}
              aria-controls={panelId}
              onClick={() => setOpenMap((prev) => ({ ...prev, [section.id]: !prev[section.id] }))}
              className={cx(
                "flex min-h-11 w-full cursor-pointer items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-[13.5px] font-semibold transition-colors",
                isCurrentSection ? "text-tl-ink" : "text-tl-muted hover:bg-panel-3 hover:text-tl-ink",
                FOCUS_RING,
              )}
            >
              <span className="truncate">{section.title}</span>
              <ChevronDown
                aria-hidden="true"
                className={cx("size-4 shrink-0 text-tl-dim transition-transform", !isOpen && "-rotate-90")}
                strokeWidth={1.9}
              />
            </button>

            <ul
              id={panelId}
              hidden={!isOpen}
              className={
                isOpen
                  ? "mt-0.5 mb-2 ml-3 flex flex-col gap-0.5 border-l border-tl-line pl-2.5"
                  : "hidden"
              }
            >
              {section.items.map((item, idx) => {
                const active = item.slug === currentSlug;
                const prevGroup = idx > 0 ? section.items[idx - 1]?.groupTitle : null;
                const showGroupHeader = Boolean(item.groupTitle && item.groupTitle !== prevGroup);
                return (
                  <li key={item.slug}>
                    {showGroupHeader && (
                      <p className="mt-2.5 mb-1 px-2.5 text-[11px] font-semibold tracking-[0.05em] text-tl-dim uppercase select-none">
                        {item.groupTitle}
                      </p>
                    )}
                    <Link
                      href={docPath(item.slug, lang, edition)}
                      aria-current={active ? "page" : undefined}
                      onClick={onNavigate}
                      className={cx(
                        "block rounded-lg px-2.5 py-1.5 text-[13.5px] leading-snug transition-colors",
                        active
                          ? "bg-tl-sel font-semibold text-tl-ac"
                          : "text-ink-2 hover:bg-panel-3 hover:text-ink",
                        FOCUS_RING,
                      )}
                    >
                      {item.navTitle}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        );
      })}
    </div>
  );
}

export function DocsSidebar(props: DocsNavProps) {
  const s = siteText(props.lang);
  const idPrefix = useId();

  return (
    <aside
      aria-label={s.docsNav}
      className="sticky top-[69px] max-h-[calc(100dvh-69px)] overflow-y-auto border-r border-tl-line py-6 pr-4 max-lg:hidden"
    >
      <div className="flex flex-col gap-3.5 pb-4">
        <DocsSearchButton lang={props.lang} />
        <DocsEditionAndVersionPickers
          lang={props.lang}
          edition={props.edition}
          currentSlug={props.currentSlug}
          otherEditionSlugs={props.otherEditionSlugs}
        />
      </div>
      <nav aria-label={s.docsNav} className="border-t border-tl-line pt-3.5">
        <CollapsibleNavSections
          lang={props.lang}
          edition={props.edition}
          currentSlug={props.currentSlug}
          tree={props.tree}
          idPrefix={idPrefix}
        />
      </nav>
    </aside>
  );
}

export function DocsMobileBar(props: DocsNavProps) {
  const s = siteText(props.lang);
  const [open, setOpen] = useState(false);
  const panelId = useId();
  const idPrefix = useId();

  useEffect(() => {
    setOpen(false);
  }, [props.currentSlug, props.edition]);

  return (
    <div className="mb-6 lg:hidden">
      <div className="flex items-center gap-2">
        <button
          type="button"
          aria-expanded={open}
          aria-controls={panelId}
          onClick={() => setOpen((prev) => !prev)}
          className={cx(
            "flex min-h-11 min-w-0 flex-1 cursor-pointer items-center justify-between gap-2 rounded-[10px] border border-tl-line2 bg-tl-panel px-3.5 text-left text-[13.5px] font-semibold text-tl-ink transition-colors hover:border-tl-ac",
            FOCUS_RING,
          )}
        >
          <span className="flex min-w-0 items-center gap-2">
            {open ? (
              <X aria-hidden="true" className="size-4 shrink-0 text-tl-ac" strokeWidth={2} />
            ) : (
              <Menu aria-hidden="true" className="size-4 shrink-0 text-tl-dim" strokeWidth={2} />
            )}
            <span className="truncate">{open ? s.mobileMenuClose : s.mobileMenuOpen}</span>
          </span>
          <span className="shrink-0 rounded-md bg-tl-sel px-2 py-0.5 font-mono text-[11.5px] font-semibold text-tl-ac uppercase">
            {props.edition} · 0.x
          </span>
        </button>

        <DocsSearchButton lang={props.lang} compact />
      </div>

      {open && (
        <div
          id={panelId}
          className="mt-2.5 rounded-[12px] border border-tl-line2 bg-tl-panel p-3.5 shadow-card"
        >
          <DocsEditionAndVersionPickers
            lang={props.lang}
            edition={props.edition}
            currentSlug={props.currentSlug}
            otherEditionSlugs={props.otherEditionSlugs}
            onNavigated={() => setOpen(false)}
          />
          <nav aria-label={s.docsNav} className="mt-3.5 border-t border-tl-line pt-3">
            <CollapsibleNavSections
              lang={props.lang}
              edition={props.edition}
              currentSlug={props.currentSlug}
              tree={props.tree}
              idPrefix={idPrefix}
              onNavigate={() => setOpen(false)}
            />
          </nav>
        </div>
      )}
    </div>
  );
}
