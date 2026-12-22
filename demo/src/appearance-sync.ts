// Shared appearance persistence across all 12 demo industry panel IDs.
// When the visitor customizes palette, font, or corners in any industry (via the right-edge Demo Drawer or the
// Account Menu Appearance drawer), the override applies across every industry until "Đặt lại" is pressed.
import { THEME_STORAGE_KEY, initialTheme, type ThemeMode } from "@renderer/shell/use-theme";
import {
  appearanceStorageKey,
  applyAppearance,
  isKnownCorners,
  isKnownFont,
  panelAppearanceDefaults,
  readStoredAppearance,
  resolveAppearance,
  type AppearanceController,
  type UserAppearance,
  writeStoredAppearance,
} from "@renderer/theme/appearance";
import { isKnownPalette } from "@renderer/theme/palettes";
import type { Corners, Palette, PanelFont, PanelInfo } from "@renderer/schema";
import { useCallback, useEffect, useMemo, useState } from "react";
import { ALL_DEMO_PANEL_IDS } from "./industries/catalog";

const DEMO_GLOBAL_APPEARANCE_KEY = "tinoleaf.demo.appearance";

export function readGlobalDemoAppearance(): UserAppearance {
  try {
    const raw = window.localStorage.getItem(DEMO_GLOBAL_APPEARANCE_KEY);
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

/** Writes `next` to the global demo key and to every one of the 12 industry panel keys so all panels stay in sync. */
export function writeAllDemoAppearances(next: UserAppearance): void {
  const clean: UserAppearance = {};
  if (next.palette && isKnownPalette(next.palette)) clean.palette = next.palette;
  if (next.font && isKnownFont(next.font)) clean.font = next.font;
  if (next.corners && isKnownCorners(next.corners)) clean.corners = next.corners;

  try {
    if (Object.keys(clean).length === 0) {
      window.localStorage.removeItem(DEMO_GLOBAL_APPEARANCE_KEY);
    } else {
      window.localStorage.setItem(DEMO_GLOBAL_APPEARANCE_KEY, JSON.stringify(clean));
    }
    if (typeof window !== "undefined" && typeof StorageEvent !== "undefined") {
      window.dispatchEvent(new StorageEvent("storage", { key: DEMO_GLOBAL_APPEARANCE_KEY }));
    }
  } catch {
    // storage blocked: keep tab functional
  }

  for (const id of ALL_DEMO_PANEL_IDS) {
    writeStoredAppearance(id, clean);
  }
}

/** Seeds a newly opened industry's per-panel storage key with the active global demo override before `<App>` mounts. */
export function ensureIndustryAppearanceSynced(panelId: string): UserAppearance {
  const globalStored = readGlobalDemoAppearance();
  const currentPanelStored = readStoredAppearance(panelId);
  if (
    currentPanelStored.palette !== globalStored.palette ||
    currentPanelStored.font !== globalStored.font ||
    currentPanelStored.corners !== globalStored.corners
  ) {
    writeStoredAppearance(panelId, globalStored);
  }
  return globalStored;
}

/** Resets appearance across all 12 demo panels and returns theme mode to `"system"`. */
export function resetAllDemoAppearanceAndTheme(activePanel?: PanelInfo): void {
  writeAllDemoAppearances({});
  try {
    window.localStorage.removeItem(THEME_STORAGE_KEY);
    if (typeof window !== "undefined" && typeof StorageEvent !== "undefined") {
      window.dispatchEvent(new StorageEvent("storage", { key: THEME_STORAGE_KEY }));
    }
  } catch {
    // storage blocked
  }
  if (activePanel) {
    const resolved = resolveAppearance(activePanel, {}, false);
    applyAppearance(resolved, initialTheme());
  }
}

/**
 * Appearance controller for the outer Demo Drawer:
 * - Writes every user choice across all 12 industry panel IDs (`writeAllDemoAppearances`).
 * - Listens for changes made inside `#tinoleaf` (Account Menu -> Giao diện) and propagates them across all 12 IDs.
 */
export function useDemoGlobalAppearance(panel: PanelInfo): AppearanceController {
  const [stored, setStored] = useState<UserAppearance>(readGlobalDemoAppearance);

  useEffect(() => {
    const currentPanelKey = appearanceStorageKey(panel.id);
    const onStorage = (event: StorageEvent) => {
      if (event.key === DEMO_GLOBAL_APPEARANCE_KEY || event.key === null) {
        const next = readGlobalDemoAppearance();
        setStored((prev) =>
          prev.palette === next.palette && prev.font === next.font && prev.corners === next.corners ? prev : next,
        );
        return;
      }
      if (event.key === currentPanelKey) {
        const fromPanel = readStoredAppearance(panel.id);
        const globalNow = readGlobalDemoAppearance();
        if (
          fromPanel.palette !== globalNow.palette ||
          fromPanel.font !== globalNow.font ||
          fromPanel.corners !== globalNow.corners
        ) {
          setStored(fromPanel);
          writeAllDemoAppearances(fromPanel);
        }
      }
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, [panel.id]);

  const defaults = useMemo(() => panelAppearanceDefaults(panel), [panel]);
  const resolved = useMemo(() => resolveAppearance(panel, stored, false), [panel, stored]);

  const setPalette = useCallback(
    (next: "default" | Palette) => {
      const prev = readGlobalDemoAppearance();
      const copy: UserAppearance = { ...prev };
      if (next === "default") delete copy.palette;
      else copy.palette = next;
      setStored(copy);
      writeAllDemoAppearances(copy);
    },
    [],
  );

  const setFont = useCallback((next: PanelFont) => {
    const prev = readGlobalDemoAppearance();
    const copy: UserAppearance = { ...prev, font: next };
    setStored(copy);
    writeAllDemoAppearances(copy);
  }, []);

  const setCorners = useCallback((next: Corners) => {
    const prev = readGlobalDemoAppearance();
    const copy: UserAppearance = { ...prev, corners: next };
    setStored(copy);
    writeAllDemoAppearances(copy);
  }, []);

  const resetAppearance = useCallback(() => {
    setStored({});
    writeAllDemoAppearances({});
  }, []);

  const selectedPalette: "default" | Palette =
    stored.palette !== undefined && stored.palette !== defaults.palette ? stored.palette : "default";
  const hasOverrides = Object.keys(stored).length > 0;

  return {
    enabled: true,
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

export type { ThemeMode };
