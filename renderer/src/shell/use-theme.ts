// Light, dark, or follow-system mode: the user's explicit choice is stored in localStorage (`tinoleaf.theme`);
// "system" removes the key and reacts immediately when OS color scheme changes. tino-ui reads `<html data-theme="dark">`;
// main.tsx applies the resolved theme before the first paint.
import { useCallback, useEffect, useState } from "react";

export type Theme = "light" | "dark";
export type ThemeMode = "light" | "dark" | "system";

export const THEME_STORAGE_KEY = "tinoleaf.theme";
const DARK_QUERY = "(prefers-color-scheme: dark)";

function storedMode(): Theme | null {
  try {
    const value = window.localStorage.getItem(THEME_STORAGE_KEY);
    return value === "light" || value === "dark" ? value : null;
  } catch {
    return null; // storage blocked: follow the system
  }
}

function systemTheme(): Theme {
  return window.matchMedia?.(DARK_QUERY).matches ? "dark" : "light";
}

function notifyThemeStorage(): void {
  if (typeof window === "undefined" || typeof StorageEvent === "undefined") return;
  window.dispatchEvent(new StorageEvent("storage", { key: THEME_STORAGE_KEY }));
}

export function initialThemeMode(): ThemeMode {
  return storedMode() ?? "system";
}

export function resolveTheme(mode: ThemeMode): Theme {
  return mode === "system" ? systemTheme() : mode;
}

export function initialTheme(): Theme {
  return resolveTheme(initialThemeMode());
}

export function applyTheme(theme: Theme) {
  if (theme === "dark") document.documentElement.dataset.theme = "dark";
  else delete document.documentElement.dataset.theme;
}

export function useTheme(): {
  theme: Theme;
  mode: ThemeMode;
  setMode: (next: ThemeMode) => void;
  toggle: () => void;
} {
  const [mode, setModeState] = useState<ThemeMode>(initialThemeMode);
  const [osTheme, setOsTheme] = useState<Theme>(systemTheme);

  const theme: Theme = mode === "system" ? osTheme : mode;

  useEffect(() => applyTheme(theme), [theme]);

  useEffect(() => {
    const media = window.matchMedia?.(DARK_QUERY);
    if (!media) return;
    const sync = (event?: MediaQueryListEvent) => {
      setOsTheme((event ? event.matches : media.matches) ? "dark" : "light");
    };
    sync();
    media.addEventListener?.("change", sync);
    return () => media.removeEventListener?.("change", sync);
  }, []);

  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      if (event.key !== THEME_STORAGE_KEY && event.key !== null) return;
      const next = initialThemeMode();
      setModeState((prev) => (prev === next ? prev : next));
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  const setMode = useCallback((next: ThemeMode) => {
    setModeState(next);
    try {
      if (next === "system") {
        window.localStorage.removeItem(THEME_STORAGE_KEY);
      } else {
        window.localStorage.setItem(THEME_STORAGE_KEY, next);
      }
      notifyThemeStorage();
    } catch {
      // storage blocked: the choice lasts until reload
    }
  }, []);

  const toggle = useCallback(() => {
    setModeState((currentMode) => {
      const currentTheme = currentMode === "system" ? systemTheme() : currentMode;
      const next: Theme = currentTheme === "dark" ? "light" : "dark";
      try {
        window.localStorage.setItem(THEME_STORAGE_KEY, next);
        notifyThemeStorage();
      } catch {
        // storage blocked: the choice lasts until reload
      }
      return next;
    });
  }, []);

  return { theme, mode, setMode, toggle };
}
