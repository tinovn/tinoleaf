// Per-panel appearance resolution, DOM application, and localStorage persistence (schema/v1 1.18).
// - Auth routes (login, forgot-password, reset-password) always use the panel's declared defaults.
// - Panels without `appearance.user_choice` ignore any stored localStorage entry.
// - Unknown keys from either server or localStorage fall back silently to defaults without breaking the page.
// - Default panels (Inter, round corners) never set `data-font` or `data-corner`, so zero extra fonts are requested.
import { useCallback, useEffect, useMemo, useState } from "react";
import { applyBrandColor, clearBrandColor } from "../brand/brand-tokens";
import { applyChromeColor, clearChromeColor } from "../brand/chrome-tokens";
import { applyHeroColor, clearHeroColor } from "../brand/hero-tokens";
import type { Route } from "../router";
import type { Corners, Palette, PanelFont, PanelInfo } from "../schema";
import type { Theme } from "../shell/use-theme";
import { clearDarkSurfaceTint, applyDarkSurfaceTint } from "./dark-surface-tokens";
import { clearPaletteSwatchSheet, isKnownPalette, resolvePaletteColors } from "./palettes";

export const PANEL_FONTS: readonly PanelFont[] = ["inter", "nunito", "plex", "source", "system"] as const;
export const PANEL_CORNERS: readonly Corners[] = ["round", "soft"] as const;

const FONT_SET = new Set<string>(PANEL_FONTS);
const CORNER_SET = new Set<string>(PANEL_CORNERS);

export function isKnownFont(value: unknown): value is PanelFont {
  return typeof value === "string" && FONT_SET.has(value);
}

export function isKnownCorners(value: unknown): value is Corners {
  return typeof value === "string" && CORNER_SET.has(value);
}

export function isAuthRoute(routeName: Route["name"]): boolean {
  return routeName === "login" || routeName === "forgot-password" || routeName === "reset-password";
}

export function appearanceStorageKey(panelId: string): string {
  return `tinoleaf.appearance.${panelId}`;
}

/** Partial override persisted in `localStorage`: only keys the user explicitly changed from panel defaults. */
export interface UserAppearance {
  palette?: Palette;
  font?: PanelFont;
  corners?: Corners;
}

export interface PanelAppearanceDefaults {
  readonly palette: Palette | undefined;
  readonly font: PanelFont;
  readonly corners: Corners;
}

export interface ResolvedAppearance {
  readonly palette: Palette | undefined;
  readonly font: PanelFont;
  readonly corners: Corners;
  readonly brandColor: string | undefined;
  readonly chromeColor: string | undefined;
}

export function readStoredAppearance(panelId: string): UserAppearance {
  try {
    const raw = window.localStorage.getItem(appearanceStorageKey(panelId));
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    const obj = parsed as Record<string, unknown>;
    const out: UserAppearance = {};
    if (isKnownPalette(obj.palette)) out.palette = obj.palette;
    if (isKnownFont(obj.font)) out.font = obj.font;
    if (isKnownCorners(obj.corners)) out.corners = obj.corners;
    return out;
  } catch {
    return {};
  }
}

export function writeStoredAppearance(panelId: string, next: UserAppearance): void {
  const clean: UserAppearance = {};
  if (next.palette && isKnownPalette(next.palette)) clean.palette = next.palette;
  if (next.font && isKnownFont(next.font)) clean.font = next.font;
  if (next.corners && isKnownCorners(next.corners)) clean.corners = next.corners;
  const key = appearanceStorageKey(panelId);
  try {
    if (Object.keys(clean).length === 0) {
      window.localStorage.removeItem(key);
    } else {
      window.localStorage.setItem(key, JSON.stringify(clean));
    }
    if (typeof window !== "undefined" && typeof StorageEvent !== "undefined") {
      window.dispatchEvent(new StorageEvent("storage", { key }));
    }
  } catch {
    // storage blocked: choices stay in memory for the current tab
  }
}

export function panelAppearanceDefaults(panel: PanelInfo): PanelAppearanceDefaults {
  const raw = panel.appearance;
  return {
    palette: isKnownPalette(raw?.palette) ? raw.palette : undefined,
    font: isKnownFont(raw?.font) ? raw.font : "inter",
    corners: isKnownCorners(raw?.corners) ? raw.corners : "round",
  };
}

/**
 * Palette key that is visually identical to the panel's "Default" option and should be hidden from the
 * palette picker grid to avoid duplicate swatches:
 * - Panel declared `appearance.palette = X` -> hide `X`.
 * - Panel declared neither `brand.color` nor `brand.chrome_color` (original Tino green) -> hide `leaf`.
 * - Panel declared custom `brand.color` or `brand.chrome_color` -> hide nothing (all 8 palettes are distinct).
 */
export function hiddenPaletteForPanel(panel: PanelInfo): Palette | undefined {
  const declared = panelAppearanceDefaults(panel).palette;
  if (declared) return declared;
  if (!panel.brand.color && !panel.brand.chrome_color) return "leaf";
  return undefined;
}

/** Resolves effective appearance for the current route and user overrides. */
export function resolveAppearance(
  panel: PanelInfo,
  stored: UserAppearance,
  authRoute: boolean,
): ResolvedAppearance {
  const defaults = panelAppearanceDefaults(panel);
  const allowUser = Boolean(panel.appearance?.user_choice) && !authRoute;
  const palette = allowUser && stored.palette !== undefined ? stored.palette : defaults.palette;
  const font = allowUser && stored.font !== undefined ? stored.font : defaults.font;
  const corners = allowUser && stored.corners !== undefined ? stored.corners : defaults.corners;
  const colors = resolvePaletteColors(palette, panel.brand);
  return {
    palette,
    font,
    corners,
    brandColor: colors.brand,
    chromeColor: colors.chrome,
  };
}

/** Applies brand, chrome, hero, dark-surface tint, font, and corner tokens to the document without flashing or breaking CSP. */
export function applyAppearance(
  resolved: ResolvedAppearance,
  theme: Theme,
  root: HTMLElement = document.documentElement,
  doc: Document = document,
): void {
  // Clear dark surface overrides before applyHeroColor so non-palette panels keep applyHeroColor's --tino-shadow-hero-ring.
  clearDarkSurfaceTint(root);
  applyBrandColor(resolved.brandColor, theme, root, resolved.palette !== undefined);
  applyChromeColor(resolved.chromeColor, theme, doc);
  applyHeroColor(resolved.brandColor, resolved.chromeColor, theme, root);
  if (theme === "dark" && resolved.palette && resolved.palette !== "leaf") {
    applyDarkSurfaceTint(resolved.palette, theme, root);
  }

  if (resolved.font && resolved.font !== "inter") {
    root.dataset.font = resolved.font;
  } else {
    delete root.dataset.font;
  }

  if (resolved.corners === "soft") {
    root.dataset.corner = "soft";
  } else {
    delete root.dataset.corner;
  }
}

/** Clears all DOM mutations applied by appearance/palettes (primarily for test teardown). */
export function clearAppearance(root: HTMLElement = document.documentElement, doc: Document = document): void {
  clearDarkSurfaceTint(root);
  clearBrandColor(root);
  clearChromeColor(doc);
  clearHeroColor(root);
  clearPaletteSwatchSheet(doc);
  delete root.dataset.font;
  delete root.dataset.corner;
}

export interface AppearanceController {
  readonly enabled: boolean;
  readonly defaults: PanelAppearanceDefaults;
  readonly resolved: ResolvedAppearance;
  /** Selected palette option for the drawer: `"default"` when using the panel's declared default. */
  readonly selectedPalette: "default" | Palette;
  readonly hasOverrides: boolean;
  readonly setPalette: (next: "default" | Palette) => void;
  readonly setFont: (next: PanelFont) => void;
  readonly setCorners: (next: Corners) => void;
  readonly resetAppearance: () => void;
}

function equalUserAppearance(a: UserAppearance, b: UserAppearance): boolean {
  return a.palette === b.palette && a.font === b.font && a.corners === b.corners;
}

/** Keeps DOM appearance synced with panel defaults, theme, route (auth vs signed-in), and localStorage. */
export function useAppearance(panel: PanelInfo, theme: Theme, authRoute: boolean): AppearanceController {
  const panelId = panel.id;
  const enabled = Boolean(panel.appearance?.user_choice);
  const scopeKey = `${panelId}:${enabled ? "1" : "0"}`;
  const [stored, setStored] = useState<UserAppearance>(() => (enabled ? readStoredAppearance(panelId) : {}));
  const [seenScopeKey, setSeenScopeKey] = useState(scopeKey);

  if (scopeKey !== seenScopeKey) {
    setSeenScopeKey(scopeKey);
    setStored(enabled ? readStoredAppearance(panelId) : {});
  }

  useEffect(() => {
    if (!enabled) return;
    const targetKey = appearanceStorageKey(panelId);
    const onStorage = (event: StorageEvent) => {
      if (event.key !== targetKey && event.key !== null) return;
      const next = readStoredAppearance(panelId);
      setStored((prev) => (equalUserAppearance(prev, next) ? prev : next));
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, [enabled, panelId]);

  const defaults = useMemo(() => panelAppearanceDefaults(panel), [panel]);
  const hiddenPalette = useMemo(() => hiddenPaletteForPanel(panel), [panel]);
  const resolved = useMemo(() => resolveAppearance(panel, stored, authRoute), [panel, stored, authRoute]);

  useEffect(() => {
    applyAppearance(resolved, theme);
  }, [resolved, theme]);

  const update = useCallback(
    (updater: (prev: UserAppearance) => UserAppearance) => {
      setStored((prev) => {
        const next = updater(prev);
        writeStoredAppearance(panelId, next);
        return next;
      });
    },
    [panelId],
  );

  const setPalette = useCallback(
    (next: "default" | Palette) => {
      update((prev) => {
        const copy = { ...prev };
        if (next === "default" || next === hiddenPalette) {
          delete copy.palette;
        } else {
          copy.palette = next;
        }
        return copy;
      });
    },
    [hiddenPalette, update],
  );

  const setFont = useCallback(
    (next: PanelFont) => {
      update((prev) => {
        const copy = { ...prev };
        if (next === defaults.font) {
          delete copy.font;
        } else {
          copy.font = next;
        }
        return copy;
      });
    },
    [defaults.font, update],
  );

  const setCorners = useCallback(
    (next: Corners) => {
      update((prev) => {
        const copy = { ...prev };
        if (next === defaults.corners) {
          delete copy.corners;
        } else {
          copy.corners = next;
        }
        return copy;
      });
    },
    [defaults.corners, update],
  );

  const resetAppearance = useCallback(() => {
    setStored({});
    writeStoredAppearance(panelId, {});
  }, [panelId]);

  const selectedPalette: "default" | Palette =
    enabled && stored.palette !== undefined && stored.palette !== hiddenPalette ? stored.palette : "default";
  const hasOverrides = Object.keys(stored).length > 0;

  return {
    enabled,
    defaults,
    resolved,
    selectedPalette,
    hasOverrides,
    setPalette,
    setFont,
    setCorners,
    resetAppearance,
  };
}
