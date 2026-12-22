// "Giao diện" / "Appearance" drawer opened from the account menu when `panel.appearance.user_choice` is true.
// Live preview with real components -> Mode (Segmented) -> Palette (grid of swatch cards) -> Font (each row rendered
// in its own font) -> Corners (Segmented) -> Footer reset button. Zero hex literals, zero `style=`, zero emoji.
import { Check } from "lucide-react";
import { useEffect, useId, useMemo, useRef, type KeyboardEvent } from "react";
import { Button, Drawer, FOCUS_RING, Segmented, StatusBadge, cx } from "../tino-ui";
import { useText, type Text } from "../i18n";
import type { Corners, Palette, PanelFont, PanelInfo } from "../schema";
import type { Theme, ThemeMode } from "../shell/use-theme";
import { PANEL_FONTS, hiddenPaletteForPanel, type AppearanceController } from "./appearance";
import { PALETTES, clearPaletteSwatchSheet, syncPaletteSwatchSheet } from "./palettes";

export interface AppearanceSectionsProps {
  /** Synchronizes the palette swatch stylesheet while true (defaults to true). */
  active?: boolean;
  panel: PanelInfo;
  theme: Theme;
  appearance: AppearanceController;
  /** Optional mode section; rendered before palette when both `mode` and `onModeChange` are provided. */
  mode?: ThemeMode;
  onModeChange?: (next: ThemeMode) => void;
  /** Renders the inert component preview card above the pickers (default true). */
  showPreview?: boolean;
}

export interface AppearanceDrawerProps {
  open: boolean;
  onClose: () => void;
  panel: PanelInfo;
  theme: Theme;
  mode: ThemeMode;
  onModeChange: (next: ThemeMode) => void;
  appearance: AppearanceController;
}

type PaletteChoice = "default" | Palette;

function paletteLabel(t: Text, key: PaletteChoice): string {
  switch (key) {
    case "default":
      return t.appearancePaletteDefault;
    case "leaf":
      return t.appearancePaletteLeaf;
    case "ocean":
      return t.appearancePaletteOcean;
    case "indigo":
      return t.appearancePaletteIndigo;
    case "violet":
      return t.appearancePaletteViolet;
    case "lotus":
      return t.appearancePaletteLotus;
    case "amber":
      return t.appearancePaletteAmber;
    case "teal":
      return t.appearancePaletteTeal;
    case "slate":
      return t.appearancePaletteSlate;
  }
}

function fontLabel(t: Text, key: PanelFont): string {
  switch (key) {
    case "inter":
      return t.appearanceFontInter;
    case "nunito":
      return t.appearanceFontNunito;
    case "plex":
      return t.appearanceFontPlex;
    case "source":
      return t.appearanceFontSource;
    case "system":
      return t.appearanceFontSystem;
  }
}

export function AppearanceSections({
  active = true,
  panel,
  theme,
  appearance,
  mode,
  onModeChange,
  showPreview = true,
}: AppearanceSectionsProps) {
  const t = useText();
  const id = useId();
  const paletteRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const fontRefs = useRef<Array<HTMLButtonElement | null>>([]);

  const paletteChoices = useMemo<readonly PaletteChoice[]>(() => {
    const hidden = hiddenPaletteForPanel(panel);
    return ["default", ...PALETTES.map((p) => p.key).filter((k) => k !== hidden)];
  }, [panel]);

  useEffect(() => {
    if (!active) return;
    syncPaletteSwatchSheet(panel, theme);
    return () => clearPaletteSwatchSheet();
  }, [active, panel, theme]);

  const activePaletteIdx = Math.max(0, paletteChoices.indexOf(appearance.selectedPalette));
  const activeFontIdx = Math.max(0, PANEL_FONTS.indexOf(appearance.resolved.font));

  const onPaletteKeyDown = (e: KeyboardEvent<HTMLButtonElement>, idx: number) => {
    const len = paletteChoices.length;
    let next = -1;
    if (e.key === "ArrowRight" || e.key === "ArrowDown") next = (idx + 1) % len;
    else if (e.key === "ArrowLeft" || e.key === "ArrowUp") next = (idx - 1 + len) % len;
    else if (e.key === "Home") next = 0;
    else if (e.key === "End") next = len - 1;
    if (next < 0) return;
    const choice = paletteChoices[next];
    if (!choice) return;
    e.preventDefault();
    appearance.setPalette(choice);
    paletteRefs.current[next]?.focus();
  };

  const onFontKeyDown = (e: KeyboardEvent<HTMLButtonElement>, idx: number) => {
    const len = PANEL_FONTS.length;
    let next = -1;
    if (e.key === "ArrowDown" || e.key === "ArrowRight") next = (idx + 1) % len;
    else if (e.key === "ArrowUp" || e.key === "ArrowLeft") next = (idx - 1 + len) % len;
    else if (e.key === "Home") next = 0;
    else if (e.key === "End") next = len - 1;
    if (next < 0) return;
    const choice = PANEL_FONTS[next];
    if (!choice) return;
    e.preventDefault();
    appearance.setFont(choice);
    fontRefs.current[next]?.focus();
  };

  return (
    <div className="flex flex-col gap-6">
      {/* Live preview using real tino-ui components (inert so users do not click or Tab into it) */}
      {showPreview && (
        <section aria-labelledby={`${id}-preview`} className="flex flex-col gap-2">
          <h3 id={`${id}-preview`} className="text-[11.5px] font-bold tracking-[0.07em] text-ink-3 uppercase">
            {t.appearancePreviewLabel}
          </h3>
          <div inert className="flex flex-col gap-3 rounded-card border border-line bg-panel-2 p-4">
            <div className="flex flex-wrap items-center gap-2">
              <Button size="sm">{t.appearancePreviewButton}</Button>
              <StatusBadge tone="ok">{t.appearancePreviewOk}</StatusBadge>
              <StatusBadge tone="warn">{t.appearancePreviewWarn}</StatusBadge>
              <StatusBadge tone="bad">{t.appearancePreviewBad}</StatusBadge>
            </div>
            <p className="text-sm font-medium text-ink tabular-nums">{t.appearancePreviewOrder}</p>
          </div>
        </section>
      )}

      {/* Light / Dark / System mode */}
      {mode !== undefined && onModeChange !== undefined && (
        <section aria-labelledby={`${id}-mode`} className="flex flex-col gap-2">
          <h3 id={`${id}-mode`} className="text-sm font-semibold text-ink">
            {t.appearanceMode}
          </h3>
          <Segmented<ThemeMode>
            value={mode}
            onChange={onModeChange}
            label={t.appearanceMode}
            options={[
              ["light", t.appearanceModeLight],
              ["dark", t.appearanceModeDark],
              ["system", t.appearanceModeSystem],
            ]}
            className="w-fit max-w-full"
          />
        </section>
      )}

      {/* Colour palette grid */}
      <section aria-labelledby={`${id}-palette`} className="flex flex-col gap-2">
        <h3 id={`${id}-palette`} className="text-sm font-semibold text-ink">
          {t.appearancePalette}
        </h3>
        <div
          role="radiogroup"
          aria-labelledby={`${id}-palette`}
          className="grid grid-cols-2 gap-2"
        >
          {paletteChoices.map((key, idx) => {
            const selected = appearance.selectedPalette === key;
            const name = paletteLabel(t, key);
            return (
              <button
                key={key}
                ref={(el) => {
                  paletteRefs.current[idx] = el;
                }}
                type="button"
                role="radio"
                aria-checked={selected}
                tabIndex={idx === activePaletteIdx ? 0 : -1}
                onClick={() => appearance.setPalette(key)}
                onKeyDown={(e) => onPaletteKeyDown(e, idx)}
                className={cx(
                  "flex min-h-10 min-w-0 items-center gap-2 rounded-tile px-2.5 py-2 text-left ring-inset transition-shadow",
                  FOCUS_RING,
                  selected
                    ? "bg-brand-50 font-semibold text-ink ring-[1.5px] ring-brand-ink"
                    : "bg-panel font-medium text-ink-2 ring-1 ring-line-strong hover:text-ink hover:ring-ink-3",
                )}
              >
                <span
                  aria-hidden="true"
                  data-palette-swatch={key}
                  className="inline-flex shrink-0 items-center"
                >
                  <i className="size-3.5 rounded-full bg-(--swatch-brand) ring-1 ring-line" />
                  <i className="-ml-1 size-3.5 rounded-full bg-(--swatch-chrome) ring-1 ring-line" />
                </span>
                <span className="min-w-0 flex-1 truncate text-[13px]">{name}</span>
                <Check
                  aria-hidden="true"
                  className={cx("size-4 shrink-0 text-brand-ink", !selected && "opacity-0")}
                  strokeWidth={2.2}
                />
              </button>
            );
          })}
        </div>
      </section>

      {/* Font picker list — each option renders in its own font */}
      <section aria-labelledby={`${id}-font`} className="flex flex-col gap-2">
        <h3 id={`${id}-font`} className="text-sm font-semibold text-ink">
          {t.appearanceFont}
        </h3>
        <div role="radiogroup" aria-labelledby={`${id}-font`} className="flex flex-col gap-2">
          {PANEL_FONTS.map((key, idx) => {
            const selected = appearance.resolved.font === key;
            const name = fontLabel(t, key);
            return (
              <button
                key={key}
                ref={(el) => {
                  fontRefs.current[idx] = el;
                }}
                type="button"
                role="radio"
                aria-checked={selected}
                tabIndex={idx === activeFontIdx ? 0 : -1}
                data-font={key}
                onClick={() => appearance.setFont(key)}
                onKeyDown={(e) => onFontKeyDown(e, idx)}
                className={cx(
                  "flex min-h-12 w-full min-w-0 items-center gap-3 rounded-tile px-3 py-2 text-left font-sans ring-inset transition-shadow",
                  FOCUS_RING,
                  selected
                    ? "bg-brand-50 ring-[1.5px] ring-brand-ink"
                    : "bg-panel ring-1 ring-line-strong hover:ring-ink-3",
                )}
              >
                <span className="min-w-0 flex-1 leading-snug">
                  <span className={cx("block truncate text-sm text-ink", selected ? "font-semibold" : "font-medium")}>
                    {name}
                  </span>
                  <span className="block truncate text-xs text-ink-3 tabular-nums">
                    {t.appearanceFontSample}
                  </span>
                </span>
                <Check
                  aria-hidden="true"
                  className={cx("size-4 shrink-0 text-brand-ink", !selected && "opacity-0")}
                  strokeWidth={2.2}
                />
              </button>
            );
          })}
        </div>
      </section>

      {/* Corner radius style */}
      <section aria-labelledby={`${id}-corners`} className="flex flex-col gap-2">
        <h3 id={`${id}-corners`} className="text-sm font-semibold text-ink">
          {t.appearanceCorners}
        </h3>
        <Segmented<Corners>
          value={appearance.resolved.corners}
          onChange={appearance.setCorners}
          label={t.appearanceCorners}
          options={[
            ["round", t.appearanceCornersRound],
            ["soft", t.appearanceCornersSoft],
          ]}
          className="w-fit max-w-full"
        />
      </section>
    </div>
  );
}

export function AppearanceDrawer({
  open,
  onClose,
  panel,
  theme,
  mode,
  onModeChange,
  appearance,
}: AppearanceDrawerProps) {
  const t = useText();
  const isDefault = !appearance.hasOverrides && mode === "system";
  const handleReset = () => {
    appearance.resetAppearance();
    onModeChange("system");
  };

  return (
    <Drawer
      open={open}
      onClose={onClose}
      size="md"
      title={t.appearanceTitle}
      sub={t.appearanceSub}
      footer={
        <Button kind="secondary" size="sm" disabled={isDefault} onClick={handleReset}>
          {t.appearanceReset}
        </Button>
      }
    >
      <AppearanceSections
        active={open}
        panel={panel}
        theme={theme}
        mode={mode}
        onModeChange={onModeChange}
        appearance={appearance}
      />
    </Drawer>
  );
}
