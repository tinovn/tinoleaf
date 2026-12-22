// tino-ui 2.22.1 (5dbf3c0). Không sửa tay: chạy sync
// Nút "Bộ lọc" và khung chứa các ô chọn khi FilterBar bật `collapseSelects` (2.18.0).
// ≥ 768 px: khung nổi neo dưới nút (useFloating, rộng 300 px), các ô chọn xếp dọc có nhãn hiện, Esc / bấm ra ngoài /
// bấm lại nút thì đóng và trả focus về nút.
// ≤ 767 px: tấm trượt từ đáy rộng hết màn (aria-modal, bẫy focus, khoá cuộn qua useOverlay), có tiêu đề và nút đóng.
import { ListFilter, X } from "lucide-react";
import { useEffect, useId, useLayoutEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useLabels } from "../context/tino-ui-provider";
import type { FilterBarSelect } from "./filter-bar";
import { useFloating } from "./floating";
import { SelectInput } from "./form";
import { closeOnOutside, useLayer, useOverlay } from "./use-overlay";
import { cx, FOCUS_RING } from "./utils";

const WIDE_QUERY = "(min-width: 768px)";

function subscribeWideViewport(onChange: () => void): () => void {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") return () => {};
  const mq = window.matchMedia(WIDE_QUERY);
  mq.addEventListener("change", onChange);
  return () => mq.removeEventListener("change", onChange);
}

function getWideViewportSnapshot(): boolean {
  if (typeof window === "undefined") return true;
  if (typeof window.matchMedia === "function") return window.matchMedia(WIDE_QUERY).matches;
  return window.innerWidth >= 768;
}

export interface CollapsedFilterControlProps {
  selects?: FilterBarSelect[];
  children?: ReactNode;
  collapsedCount?: number;
  onClear?: () => void;
}

export function CollapsedFilterControl({ selects, children, collapsedCount, onClear }: CollapsedFilterControlProps) {
  const labels = useLabels();
  const [open, setOpen] = useState(false);
  const isWide = useSyncExternalStore(subscribeWideViewport, getWideViewportSnapshot, () => true);
  const panelId = useId();
  const sheetTitleId = useId();
  const buttonRef = useRef<HTMLButtonElement>(null);
  const sheetRef = useRef<HTMLDivElement>(null);
  const popoverRef = useFloating<HTMLDivElement>(open && isWide, buttonRef, "bottom-start");
  const restoreFocusRef = useRef(false);
  const skipOverlayFocusRef = useRef(false);

  const autoCount = selects?.filter((s) => s.value !== "").length ?? 0;
  const rawCount = collapsedCount ?? autoCount;
  const filterCount = Number.isFinite(rawCount) && rawCount > 0 ? Math.floor(rawCount) : 0;

  const closeAndFocus = () => {
    restoreFocusRef.current = true;
    setOpen(false);
  };

  useLayoutEffect(() => {
    if (open || !restoreFocusRef.current) return;
    restoreFocusRef.current = false;
    buttonRef.current?.focus();
  }, [open]);

  useLayer(open && isWide, closeAndFocus);
  useOverlay(open && !isWide, sheetRef, closeAndFocus, { returnFocus: skipOverlayFocusRef });

  useEffect(() => {
    if (!open || !isWide) return;
    popoverRef.current?.focus({ preventScroll: true });
  }, [open, isWide, popoverRef]);

  useEffect(() => {
    if (!open || !isWide) return;
    const onDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (!popoverRef.current?.contains(target) && !buttonRef.current?.contains(target)) {
        closeOnOutside(popoverRef.current, buttonRef.current, () => setOpen(false));
      }
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [open, isWide, popoverRef]);

  const fields = (
    <>
      {selects?.map((s, idx) => {
        const fieldId = `${panelId}-s-${idx}`;
        return (
          <div key={s.key} className="space-y-1.5">
            <label htmlFor={fieldId} className="block text-[13px] font-semibold text-ink-2">
              {s.label}
            </label>
            <SelectInput
              id={fieldId}
              size={isWide ? "sm" : "md"}
              value={s.value}
              disabled={s.disabled}
              onChange={(e) => s.onChange(e.target.value)}
              options={s.options}
              className={s.className}
            />
          </div>
        );
      })}
      {children}
    </>
  );

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        onClick={() => {
          if (open) closeAndFocus();
          else setOpen(true);
        }}
        className={cx(
          "inline-flex h-[38px] shrink-0 cursor-pointer items-center gap-2 rounded-full px-3.5 text-sm font-medium whitespace-nowrap ring-inset transition-colors",
          FOCUS_RING,
          open
            ? filterCount > 0
              ? "bg-brand-50 text-ink ring-[1.5px] ring-brand-ink"
              : "bg-panel text-ink ring-[1.5px] ring-brand-ink"
            : filterCount > 0
              ? "bg-brand-50 text-ink ring-1 ring-brand-ink hover:bg-brand-100"
              : "bg-panel text-ink ring-1 ring-line-2 hover:ring-ink-4",
        )}
      >
        <ListFilter
          aria-hidden="true"
          className={cx("size-4 shrink-0", open || filterCount > 0 ? "text-brand-ink" : "text-ink-2")}
          strokeWidth={2}
        />
        <span>{labels.filtersButton}</span>
        {filterCount > 0 && (
          <>
            {" "}
            <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-brand-fill px-1.5 text-xs leading-none font-semibold text-on-brand tabular-nums">
              {filterCount}
            </span>
          </>
        )}
      </button>

      {open &&
        isWide &&
        createPortal(
          <div
            ref={popoverRef}
            id={panelId}
            role="dialog"
            aria-label={labels.filtersButton}
            tabIndex={-1}
            className="z-90 flex max-h-[calc(100dvh-16px)] w-[300px] max-w-[calc(100vw-16px)] flex-col rounded-2xl bg-panel text-sm text-ink shadow-pop focus:outline-hidden"
          >
            <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-4">{fields}</div>
            {onClear && (
              <footer className="flex shrink-0 items-center justify-end border-t border-line px-4 py-2.5">
                <button
                  type="button"
                  onClick={onClear}
                  className={cx(
                    "inline-flex h-8 cursor-pointer items-center rounded-lg px-2.5 text-[13px] font-semibold text-brand-ink transition-colors hover:bg-brand-50",
                    FOCUS_RING,
                  )}
                >
                  {labels.clearFilters}
                </button>
              </footer>
            )}
          </div>,
          document.body,
        )}

      {open &&
        !isWide &&
        createPortal(
          <div className="fixed inset-0 z-80">
            <div aria-hidden="true" onClick={closeAndFocus} className="absolute inset-0 bg-scrim" />
            <div
              ref={sheetRef}
              id={panelId}
              role="dialog"
              aria-modal="true"
              aria-labelledby={sheetTitleId}
              tabIndex={-1}
              className="absolute inset-x-0 bottom-0 flex max-h-[85dvh] w-full flex-col rounded-t-card bg-panel text-sm text-ink shadow-pop focus:outline-hidden"
            >
              <header className="flex shrink-0 items-center justify-between gap-3 border-b border-line px-4 py-3.5">
                <h2 id={sheetTitleId} className="text-base font-bold tracking-[-0.01em] text-ink">
                  {labels.filtersButton}
                </h2>
                <button
                  type="button"
                  aria-label={labels.close}
                  onClick={closeAndFocus}
                  className={cx(
                    "-mr-1 grid size-8 shrink-0 cursor-pointer place-items-center rounded-full text-ink-3 hover:bg-panel-3 hover:text-ink",
                    FOCUS_RING,
                  )}
                >
                  <X aria-hidden="true" className="size-[18px]" strokeWidth={2} />
                </button>
              </header>
              <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-4 py-4">{fields}</div>
              {onClear && (
                <footer className="flex shrink-0 items-center justify-end border-t border-line px-4 py-3">
                  <button
                    type="button"
                    onClick={onClear}
                    className={cx(
                      "inline-flex h-9 cursor-pointer items-center rounded-lg px-3 text-sm font-semibold text-brand-ink transition-colors hover:bg-brand-50",
                      FOCUS_RING,
                    )}
                  >
                    {labels.clearFilters}
                  </button>
                </footer>
              )}
            </div>
          </div>,
          document.body,
        )}
    </>
  );
}
