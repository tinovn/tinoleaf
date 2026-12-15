"use client";
// Shared interactive preview frame for Component Showcase pages:
// renders a header bar with an independent Light/Dark toggle for the preview surface and an optional JSON value bar.
import { cx, FOCUS_RING } from "@tino/ui";
import { Moon, RotateCcw, Sun } from "lucide-react";
import { useState, type ReactNode } from "react";
import { siteText } from "../content/site-text";
import { useSiteEnv, type Theme } from "../env";

export interface ShowcaseFrameProps {
  children: ReactNode;
  valuePreview?: unknown;
  onReset?: () => void;
}

export function ShowcaseFrame({ children, valuePreview, onReset }: ShowcaseFrameProps) {
  const { lang, theme } = useSiteEnv();
  const s = siteText(lang);
  const [overrideTheme, setOverrideTheme] = useState<Theme | null>(null);
  const previewTheme: Theme = overrideTheme ?? theme;
  const isDark = previewTheme === "dark";
  const toggleLabel = isDark ? s.showcaseToLight : s.showcaseToDark;

  return (
    <figure
      data-component-showcase
      className="overflow-hidden rounded-[12px] border border-tl-line2 bg-tl-panel shadow-card"
    >
      <figcaption className="flex flex-wrap items-center justify-between gap-2 border-b border-tl-line bg-tl-bar px-4 py-2">
        <span className="text-[13px] font-semibold text-tl-ink">{s.previewLabel}</span>
        <div className="flex items-center gap-2">
          {onReset && (
            <button
              type="button"
              data-showcase-reset
              onClick={onReset}
              className={cx(
                "inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-[9px] border border-tl-line2 bg-tl-panel px-3 text-[12.5px] font-medium text-tl-muted transition-colors hover:border-tl-ac hover:text-tl-ink",
                FOCUS_RING,
              )}
            >
              <RotateCcw aria-hidden="true" className="size-3.5" strokeWidth={2} />
              <span>{s.showcaseReset}</span>
            </button>
          )}
          <button
            type="button"
            data-showcase-theme-toggle
            aria-label={toggleLabel}
            title={toggleLabel}
            onClick={() => setOverrideTheme(isDark ? "light" : "dark")}
            className={cx(
              "inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-[9px] border border-tl-line2 bg-tl-panel px-3 text-[12.5px] font-medium text-tl-ink transition-colors hover:border-tl-ac hover:text-tl-ac",
              FOCUS_RING,
            )}
          >
            {isDark ? (
              <Sun aria-hidden="true" className="size-4" strokeWidth={1.9} />
            ) : (
              <Moon aria-hidden="true" className="size-4" strokeWidth={1.9} />
            )}
            <span>{isDark ? s.showcaseLightShort : s.showcaseDarkShort}</span>
          </button>
        </div>
      </figcaption>

      <div data-showcase-surface data-theme={previewTheme} className="bg-canvas p-6 text-ink max-sm:p-4">
        {children}
      </div>

      {valuePreview !== undefined && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-tl-line bg-tl-code px-4 py-2 font-mono text-[12px] text-tl-muted">
          <span className="text-tl-dim">{s.showcaseValueLabel}</span>
          <code data-showcase-json className="truncate text-tl-ac">
            {JSON.stringify(valuePreview)}
          </code>
        </div>
      )}
    </figure>
  );
}
