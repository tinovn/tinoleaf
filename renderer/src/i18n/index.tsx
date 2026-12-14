// Renderer text by language. The panel language comes from Boot.panel.locale (switching is P5).
import { createContext, useContext, type ReactNode } from "react";
import type { Locale } from "../schema";
import { en } from "./en";
import { vi, type Text } from "./vi";

export type { Text };

const TEXT: Record<Locale, Text> = { vi, en };

const TextContext = createContext<Text>(vi);

export function TextProvider({ locale, children }: { locale: Locale; children: ReactNode }) {
  return <TextContext.Provider value={TEXT[locale] ?? vi}>{children}</TextContext.Provider>;
}

export const useText = (): Text => useContext(TextContext);

/** "Thử lại sau 15 phút" from Retry-After seconds (seconds below one minute). */
export function retryAfterText(t: Text, seconds: number | undefined): string {
  if (seconds === undefined) return t.retryLater;
  return seconds < 60 ? t.retryAfterSeconds(Math.max(1, seconds)) : t.retryAfterMinutes(Math.ceil(seconds / 60));
}
