// Language the user reads the panel in: their choice kept in localStorage (`tinoleaf.locale`), else panel.locale;
// a panel with `single_locale` is always in panel.locale.
// Switching loads any non-default dictionary chunk before flipping state so the interface never flashes half-translated,
// and sets <html lang> for screen readers and hyphenation.
import { useCallback, useEffect, useRef, useState } from "react";
import type { Locale, PanelInfo } from "../schema";
import { ensureLocaleLoaded, isLocaleLoaded } from "./registry";

const KEY = "tinoleaf.locale";

export function readStoredLocale(): Locale | null {
  try {
    const value = window.localStorage.getItem(KEY);
    return value === "vi" || value === "en" ? value : null;
  } catch {
    return null; // storage blocked: the panel's language
  }
}

/** The language to start in: the user's choice, unless the panel has one language only (`single_locale`). */
export function initialLocale(panel: Pick<PanelInfo, "locale" | "single_locale">): Locale {
  return (panel.single_locale ? null : readStoredLocale()) ?? panel.locale;
}

function persistLocale(next: Locale): void {
  try {
    window.localStorage.setItem(KEY, next);
  } catch {
    // storage blocked: the choice lasts until reload
  }
}

export function useLocaleChoice(
  panel: Pick<PanelInfo, "locale" | "single_locale">,
  onLoadError?: () => void,
): [Locale, (next: Locale) => void] {
  const desiredInitial = initialLocale(panel);
  const [locale, setLocale] = useState<Locale>(() => (isLocaleLoaded(desiredInitial) ? desiredInitial : "vi"));
  const requestSeq = useRef(0);
  const mountedRef = useRef(true);
  const onLoadErrorRef = useRef(onLoadError);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    onLoadErrorRef.current = onLoadError;
  }, [onLoadError]);

  useEffect(() => {
    document.documentElement.lang = locale;
  }, [locale]);

  useEffect(() => {
    if (isLocaleLoaded(desiredInitial)) return;
    let active = true;
    void ensureLocaleLoaded(desiredInitial).then(
      () => {
        if (active) setLocale(desiredInitial);
      },
      () => {
        if (active) onLoadErrorRef.current?.();
      },
    );
    return () => {
      active = false;
    };
  }, [desiredInitial]);

  const choose = useCallback((next: Locale) => {
    const seq = ++requestSeq.current;
    if (isLocaleLoaded(next)) {
      setLocale(next);
      persistLocale(next);
      return;
    }
    void ensureLocaleLoaded(next).then(
      () => {
        if (!mountedRef.current || requestSeq.current !== seq) return;
        setLocale(next);
        persistLocale(next);
      },
      () => {
        if (!mountedRef.current || requestSeq.current !== seq) return;
        onLoadErrorRef.current?.();
      },
    );
  }, []);

  return [locale, choose];
}
