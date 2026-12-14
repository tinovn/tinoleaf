// Renderer text by language. The language is the user's choice or panel.locale (use-locale.ts); pages read it with
// useLocale() for formatting, never page.panel.locale.
import { createContext, useContext, type ReactNode } from "react";
import type { Locale } from "../schema";
import { en } from "./en";
import { vi, type Text } from "./vi";

export type { Text };

const TEXT: Record<Locale, Text> = { vi, en };

const TextContext = createContext<Text>(vi);
const LocaleContext = createContext<Locale>("vi");

export function TextProvider({ locale, children }: { locale: Locale; children: ReactNode }) {
  return (
    <LocaleContext.Provider value={locale}>
      <TextContext.Provider value={TEXT[locale] ?? vi}>{children}</TextContext.Provider>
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
