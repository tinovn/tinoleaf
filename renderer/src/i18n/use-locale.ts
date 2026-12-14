// Language the user reads the panel in: their choice kept in localStorage (`tinoleaf.locale`), else panel.locale.
// Switching applies at once (no reload) and sets <html lang> for screen readers and hyphenation.
import { useCallback, useEffect, useState } from "react";
import type { Locale } from "../schema";

const KEY = "tinoleaf.locale";

function stored(): Locale | null {
  try {
    const value = window.localStorage.getItem(KEY);
    return value === "vi" || value === "en" ? value : null;
  } catch {
    return null; // storage blocked: the panel's language
  }
}

export function useLocaleChoice(panelLocale: Locale): [Locale, (next: Locale) => void] {
  const [locale, setLocale] = useState<Locale>(() => stored() ?? panelLocale);
  useEffect(() => {
    document.documentElement.lang = locale;
  }, [locale]);
  const choose = useCallback((next: Locale) => {
    setLocale(next);
    try {
      window.localStorage.setItem(KEY, next);
    } catch {
      // storage blocked: the choice lasts until reload
    }
  }, []);
  return [locale, choose];
}
