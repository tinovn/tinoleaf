// Renderer text by language. The language is the user's choice or panel.locale (use-locale.ts); pages read it with
// useLocale() for formatting, never page.panel.locale. Vietnamese is bundled eagerly; English loads on demand.
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import type { Locale } from "../schema";
import { ensureLocaleLoaded, getLocaleText, isLocaleLoaded } from "./registry";
import { vi, type Text } from "./vi";

export type { Text };

const TextContext = createContext<Text>(vi);
const LocaleContext = createContext<Locale>("vi");

export function TextProvider({ locale, children }: { locale: Locale; children: ReactNode }) {
  const [, setRevision] = useState(0);
  const ready = isLocaleLoaded(locale);

  useEffect(() => {
    if (ready) return;
    let active = true;
    void ensureLocaleLoaded(locale)
      .then(() => {
        if (active) setRevision((n) => n + 1);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [locale, ready]);

  return (
    <LocaleContext.Provider value={locale}>
      <TextContext.Provider value={getLocaleText(locale)}>{children}</TextContext.Provider>
    </LocaleContext.Provider>
  );
}

export const useText = (): Text => useContext(TextContext);
export const useLocale = (): Locale => useContext(LocaleContext);

/** An app label inside a renderer sentence: "Mã sản phẩm" → "mã sản phẩm" ("Sao chép mã sản phẩm"). */
export function lowerFirst(s: string, locale: string): string {
  // An abbreviation such as "SKU" or "VAT" keeps its capitals.
  const word = s.split(" ")[0] ?? "";
  if (word.length > 1 && word === word.toLocaleUpperCase(locale)) return s;
  return s.charAt(0).toLocaleLowerCase(locale) + s.slice(1);
}

/** "Thử lại sau 15 phút" from Retry-After seconds (seconds below one minute). */
export function retryAfterText(t: Text, seconds: number | undefined): string {
  if (seconds === undefined) return t.retryLater;
  return seconds < 60 ? t.retryAfterSeconds(Math.max(1, seconds)) : t.retryAfterMinutes(Math.ceil(seconds / 60));
}
