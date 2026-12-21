"use client";
// Sidebar Edition ("Rust · Laravel for Rust" / "Go · Laravel Go" / "PHP · Laravel PHP") and Version ("0.x") pickers.
// Switching editions keeps the matching page slug or falls back to the section overview when edition-specific.
import { cx, FOCUS_RING, useTinoLink } from "@tino/ui";
import { Check, ChevronsUpDown } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { siteText } from "../content/site-text";
import type { Lang } from "../i18n";
import type { DocEdition } from "../lib/docs-types";
import { DOC_VERSION, docPath, switchEditionSlug } from "../lib/routes";
import { writeStack } from "./stack-tabs";

export interface DocsPickersProps {
  lang: Lang;
  edition: DocEdition;
  currentSlug: string;
  editionSlugs: Record<DocEdition, readonly string[]>;
  onNavigated?: () => void;
}

export function DocsEditionAndVersionPickers({
  lang,
  edition,
  currentSlug,
  editionSlugs,
  onNavigated,
}: DocsPickersProps) {
  const s = siteText(lang);
  const { navigate } = useTinoLink();
  const [openMenu, setOpenMenu] = useState<"edition" | "version" | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const editionBtnId = useId();
  const versionBtnId = useId();

  useEffect(() => {
    writeStack(edition);
  }, [edition]);

  useEffect(() => {
    if (!openMenu) {
      return;
    }
    const onPointerDown = (event: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) {
        setOpenMenu(null);
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpenMenu(null);
      }
    };
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [openMenu]);

  const editions: Array<{ id: DocEdition; name: string; sub: string }> = [
    { id: "rust", name: "Rust", sub: s.editionRustSub },
    { id: "go", name: "Go", sub: s.editionGoSub },
    { id: "php", name: "PHP", sub: s.editionPhpSub },
  ];
  const currentEditionMeta = editions.find((item) => item.id === edition) ?? editions[0]!;

  const selectEdition = (nextEdition: DocEdition) => {
    setOpenMenu(null);
    if (nextEdition === edition) {
      return;
    }
    writeStack(nextEdition);
    const targetSlug = switchEditionSlug(currentSlug, editionSlugs[nextEdition]);
    onNavigated?.();
    navigate(docPath(targetSlug, lang, nextEdition));
  };

  return (
    <div ref={rootRef} className="flex flex-col gap-2.5">
      <div className="relative">
        <span id={editionBtnId} className="mb-1 block px-1 text-[11.5px] font-semibold text-tl-dim">
          {s.editionLabel}
        </span>
        <button
          type="button"
          data-docs-edition-picker
          aria-labelledby={editionBtnId}
          aria-haspopup="listbox"
          aria-expanded={openMenu === "edition"}
          onClick={() => setOpenMenu((prev) => (prev === "edition" ? null : "edition"))}
          className={cx(
            "flex min-h-11 w-full cursor-pointer items-center justify-between gap-2 rounded-[10px] border border-tl-line2 bg-tl-panel px-3 py-2 text-left transition-colors hover:border-tl-ac",
            FOCUS_RING,
          )}
        >
          <span className="min-w-0 flex-1 truncate text-[13.5px]">
            <b className="font-semibold text-tl-ink">{currentEditionMeta.name}</b>
            <span className="ml-1.5 text-tl-dim">· {currentEditionMeta.sub}</span>
          </span>
          <ChevronsUpDown aria-hidden="true" className="size-4 shrink-0 text-tl-dim" strokeWidth={1.8} />
        </button>

        {openMenu === "edition" && (
          <div
            role="listbox"
            aria-labelledby={editionBtnId}
            className="absolute inset-x-0 z-30 mt-1.5 overflow-hidden rounded-[10px] border border-tl-line2 bg-tl-panel p-1 shadow-pop"
          >
            {editions.map((item) => {
              const active = item.id === edition;
              return (
                <button
                  key={item.id}
                  type="button"
                  role="option"
                  data-edition-option={item.id}
                  aria-selected={active}
                  onClick={() => selectEdition(item.id)}
                  className={cx(
                    "flex min-h-11 w-full cursor-pointer items-center justify-between gap-2 rounded-[8px] px-2.5 py-2 text-left text-[13.5px] transition-colors",
                    active ? "bg-tl-sel text-tl-ink" : "text-tl-muted hover:bg-panel-3 hover:text-tl-ink",
                    FOCUS_RING,
                  )}
                >
                  <span className="min-w-0 flex-1 truncate">
                    <b className="font-semibold text-tl-ink">{item.name}</b>
                    <span className="ml-1.5 text-tl-dim">· {item.sub}</span>
                  </span>
                  {active && <Check aria-hidden="true" className="size-4 shrink-0 text-tl-ac" strokeWidth={2.2} />}
                </button>
              );
            })}
          </div>
        )}
      </div>

      <div className="relative">
        <span id={versionBtnId} className="mb-1 block px-1 text-[11.5px] font-semibold text-tl-dim">
          {s.versionLabel}
        </span>
        <button
          type="button"
          data-docs-version-picker
          aria-labelledby={versionBtnId}
          aria-haspopup="listbox"
          aria-expanded={openMenu === "version"}
          onClick={() => setOpenMenu((prev) => (prev === "version" ? null : "version"))}
          className={cx(
            "flex min-h-11 w-full cursor-pointer items-center justify-between gap-2 rounded-[10px] border border-tl-line2 bg-tl-panel px-3 py-2 text-left transition-colors hover:border-tl-ac",
            FOCUS_RING,
          )}
        >
          <span className="font-mono text-[13px] font-semibold text-tl-ink">{DOC_VERSION}</span>
          <ChevronsUpDown aria-hidden="true" className="size-4 shrink-0 text-tl-dim" strokeWidth={1.8} />
        </button>

        {openMenu === "version" && (
          <div
            role="listbox"
            aria-labelledby={versionBtnId}
            className="absolute inset-x-0 z-30 mt-1.5 overflow-hidden rounded-[10px] border border-tl-line2 bg-tl-panel p-1 shadow-pop"
          >
            <button
              type="button"
              role="option"
              aria-selected="true"
              onClick={() => setOpenMenu(null)}
              className={cx(
                "flex min-h-11 w-full cursor-pointer items-center justify-between gap-2 rounded-[8px] bg-tl-sel px-2.5 py-2 text-left font-mono text-[13px] font-semibold text-tl-ink",
                FOCUS_RING,
              )}
            >
              <span>{DOC_VERSION}</span>
              <Check aria-hidden="true" className="size-4 shrink-0 text-tl-ac" strokeWidth={2.2} />
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
