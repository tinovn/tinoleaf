// Light or dark: the user's choice kept in localStorage (`tinoleaf.theme`), else the system setting. tino-ui reads
// `<html data-theme="dark">`; main.tsx applies the theme before the first paint.
import { useCallback, useEffect, useState } from "react";

export type Theme = "light" | "dark";

const KEY = "tinoleaf.theme";

function stored(): Theme | null {
  try {
    const value = window.localStorage.getItem(KEY);
    return value === "light" || value === "dark" ? value : null;
  } catch {
    return null; // storage blocked: follow the system
  }
}

export function initialTheme(): Theme {
  return stored() ?? (window.matchMedia?.("(prefers-color-scheme: dark)").matches ? "dark" : "light");
}

export function applyTheme(theme: Theme) {
  if (theme === "dark") document.documentElement.dataset.theme = "dark";
  else delete document.documentElement.dataset.theme;
}

export function useTheme(): { theme: Theme; toggle: () => void } {
  const [theme, setTheme] = useState(initialTheme);
  useEffect(() => applyTheme(theme), [theme]);
  const toggle = useCallback(() => {
    setTheme((current) => {
      const next = current === "dark" ? "light" : "dark";
      try {
        window.localStorage.setItem(KEY, next);
      } catch {
        // storage blocked: the choice lasts until reload
      }
      return next;
    });
  }, []);
  return { theme, toggle };
}
