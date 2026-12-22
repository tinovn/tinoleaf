// Language the user reads the panel in: their choice kept in localStorage (`tinoleaf.locale`), else panel.locale.
// Switching loads any non-default dictionary chunk before flipping state so the interface never flashes half-translated,
// and sets <html lang> for screen readers and hyphenation.
import { useCallback, useEffect, useRef, useState } from "react";
import type { Locale } from "../schema";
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

function persistLocale(next: Locale): void {
  try {
    window.localStorage.setItem(KEY, next);
  } catch {
    // storage blocked: the choice lasts until reload
  }
}

export function useLocaleChoice(
  panelLocale: Locale,
  onLoadError?: () => void,
): [Locale, (next: Locale) => void] {
  const desiredInitial = readStoredLocale() ?? panelLocale;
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
