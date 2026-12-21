"use client";
// Local build-time JSON search modal (Cmd+K / Ctrl+K) for Tinoleaf documentation.
import { cx, FOCUS_RING, useTinoLink } from "@tino/ui";
import { CornerDownLeft, FileText, Hash, Search, X } from "lucide-react";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { siteText } from "../content/site-text";
import type { Lang } from "../i18n";
import { rankSearchEntries, type SearchMatch } from "../lib/docs-search-rank";
import type { DocEdition, SearchDocEntry } from "../lib/docs-types";

const OPEN_SEARCH_EVENT = "tinoleaf:open-docs-search";
const indexCache = new Map<string, SearchDocEntry[]>();

export function openDocsSearch(): void {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event(OPEN_SEARCH_EVENT));
  }
}

export function DocsSearchButton({ lang, compact = false }: { lang: Lang; compact?: boolean }) {
  const s = siteText(lang);
  if (compact) {
    return (
      <button
        type="button"
        data-docs-search-trigger
        onClick={openDocsSearch}
        aria-label={s.searchTrigger}
        className={cx(
          "inline-flex min-h-11 shrink-0 cursor-pointer items-center gap-2 rounded-[10px] border border-tl-line2 bg-tl-panel px-3.5 text-[13.5px] font-medium text-tl-ink transition-colors hover:border-tl-ac hover:text-tl-ac",
          FOCUS_RING,
        )}
      >
        <Search aria-hidden="true" className="size-4 text-tl-dim" strokeWidth={1.9} />
        <span className="max-xs:sr-only">{s.searchTrigger}</span>
      </button>
    );
  }
  return (
    <button
      type="button"
      data-docs-search-trigger
      onClick={openDocsSearch}
      className={cx(
        "flex min-h-11 w-full cursor-pointer items-center justify-between gap-2 rounded-[10px] border border-tl-line2 bg-tl-panel px-3 py-2 text-left text-[13.5px] text-tl-muted transition-colors hover:border-tl-ac hover:text-tl-ink",
        FOCUS_RING,
      )}
    >
      <span className="flex min-w-0 items-center gap-2">
        <Search aria-hidden="true" className="size-4 shrink-0 text-tl-dim" strokeWidth={1.9} />
        <span className="truncate">{s.searchTrigger}</span>
      </span>
      <kbd className="shrink-0 rounded-md border border-tl-line2 bg-tl-bg px-1.5 py-0.5 font-mono text-[11px] text-tl-dim">
        ⌘K
      </kbd>
    </button>
  );
}

export function DocsSearchModal({ lang, edition }: { lang: Lang; edition: DocEdition }) {
  const s = siteText(lang);
  const { navigate } = useTinoLink();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [entries, setEntries] = useState<SearchDocEntry[] | null>(null);
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const listboxId = useId();
  const cacheKey = `${lang}-${edition}`;

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setOpen((prev) => !prev);
      }
    };
    const onOpenEvent = () => {
      setOpen(true);
    };
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener(OPEN_SEARCH_EVENT, onOpenEvent);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener(OPEN_SEARCH_EVENT, onOpenEvent);
    };
  }, []);

  useEffect(() => {
    if (!open) {
      return;
    }
    const frame = window.requestAnimationFrame(() => {
      inputRef.current?.focus();
    });
    const cached = indexCache.get(cacheKey);
    if (cached) {
      setEntries(cached);
    } else {
      setEntries(null);
      let cancelled = false;
      void fetch(`/docs/search/${cacheKey}.json`)
        .then((res) => (res.ok ? (res.json() as Promise<SearchDocEntry[]>) : []))
        .then((data) => {
          if (!cancelled) {
            indexCache.set(cacheKey, data);
            setEntries(data);
          }
        })
        .catch(() => {
          if (!cancelled) setEntries([]);
        });
      return () => {
        cancelled = true;
        window.cancelAnimationFrame(frame);
      };
    }
    return () => {
      window.cancelAnimationFrame(frame);
    };
  }, [open, cacheKey]);

  const results = useMemo(() => (entries ? rankSearchEntries(entries, query) : []), [entries, query]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query, cacheKey]);

  if (!open) {
    return null;
  }

  const selectResult = (item: SearchMatch | undefined) => {
    if (!item) return;
    setOpen(false);
    setQuery("");
    navigate(item.href);
  };

  return (
    <div
      data-docs-search-backdrop
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) setOpen(false);
      }}
      className="fixed inset-0 z-50 flex items-start justify-center bg-tl-bg/80 p-4 pt-[10vh] backdrop-blur-xs max-sm:p-3 max-sm:pt-4"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={s.searchTrigger}
        data-docs-search-dialog
        className="flex max-h-[80dvh] w-full max-w-[620px] min-w-0 flex-col overflow-hidden rounded-[14px] border border-tl-line2 bg-tl-panel shadow-pop"
      >
        <div className="flex items-center gap-2 border-b border-tl-line px-3.5 py-2">
          <Search aria-hidden="true" className="size-4 shrink-0 text-tl-ac" strokeWidth={2} />
          <input
            ref={inputRef}
            type="search"
            role="combobox"
            aria-expanded="true"
            aria-controls={listboxId}
            aria-activedescendant={results[activeIndex] ? `${listboxId}-opt-${activeIndex}` : undefined}
            value={query}
            placeholder={s.searchPlaceholder}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Escape") {
                event.preventDefault();
                setOpen(false);
              } else if (event.key === "ArrowDown") {
                event.preventDefault();
                if (results.length > 0) setActiveIndex((prev) => (prev + 1) % results.length);
              } else if (event.key === "ArrowUp") {
                event.preventDefault();
                if (results.length > 0) setActiveIndex((prev) => (prev - 1 + results.length) % results.length);
              } else if (event.key === "Enter") {
                event.preventDefault();
                selectResult(results[activeIndex]);
              }
            }}
            className="min-h-11 min-w-0 flex-1 bg-transparent text-[15px] text-tl-ink placeholder:text-tl-dim focus:outline-none"
          />
          <button
            type="button"
            onClick={() => setOpen(false)}
            aria-label={s.searchClose}
            className={cx(
              "grid size-11 shrink-0 cursor-pointer place-items-center rounded-[9px] text-tl-muted hover:bg-panel-3 hover:text-tl-ink",
              FOCUS_RING,
            )}
          >
            <X aria-hidden="true" className="size-4" strokeWidth={2} />
          </button>
        </div>

        <div id={listboxId} role="listbox" aria-label={s.searchResultsAria} className="overflow-y-auto p-2">
          {entries === null ? (
            <p className="px-3 py-8 text-center text-[14px] text-tl-dim">{s.searchLoading}</p>
          ) : results.length === 0 ? (
            <p className="px-3 py-8 text-center text-[14px] text-tl-dim">{s.searchEmpty}</p>
          ) : (
            results.map((item, idx) => {
              const active = idx === activeIndex;
              return (
                <button
                  key={item.key}
                  id={`${listboxId}-opt-${idx}`}
                  type="button"
                  role="option"
                  aria-selected={active}
                  onMouseEnter={() => setActiveIndex(idx)}
                  onClick={() => selectResult(item)}
                  className={cx(
                    "flex min-h-11 w-full cursor-pointer items-start justify-between gap-3 rounded-[10px] px-3 py-2.5 text-left transition-colors",
                    active ? "bg-tl-sel text-tl-ink" : "text-tl-muted hover:bg-panel-2",
                    FOCUS_RING,
                  )}
                >
                  <span className="mt-0.5 shrink-0 text-tl-ac">
                    {item.headingText ? (
                      <Hash aria-hidden="true" className="size-4" strokeWidth={2} />
                    ) : (
                      <FileText aria-hidden="true" className="size-4" strokeWidth={1.9} />
                    )}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[12px] font-medium text-tl-dim">
                      {item.section} · {edition === "php" ? "PHP" : edition === "go" ? "Go" : "Rust"}
                    </span>
                    <span className="block truncate text-[14.5px] font-semibold text-tl-ink">
                      {item.title}
                      {item.headingText ? <span className="font-normal text-tl-muted"> — {item.headingText}</span> : ""}
                    </span>
                    <span className="mt-0.5 line-clamp-1 block text-[12.5px] text-tl-dim">{item.excerpt}</span>
                  </span>
                  {active && (
                    <CornerDownLeft aria-hidden="true" className="mt-1 size-4 shrink-0 text-tl-ac" strokeWidth={2} />
                  )}
                </button>
              );
            })
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-tl-line px-4 py-2 text-[12px] text-tl-dim max-sm:hidden">
          <span>↑↓ {s.searchHintNavigate}</span>
          <span>↵ {s.searchHintOpen}</span>
          <span>Esc {s.searchHintClose}</span>
        </div>
      </div>
    </div>
  );
}
