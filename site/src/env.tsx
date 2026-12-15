"use client";
// Where the site runs: language, theme and the links of the current language.
import { createContext, useContext, type ReactNode } from "react";
import type { Lang } from "./i18n";
import { createSiteHref, type SiteHref } from "./lib/routes";

export type Theme = "light" | "dark";
export { createSiteHref, toggleSiteLangPath, type SiteHref } from "./lib/routes";

export interface SiteEnv {
  lang: Lang;
  setLang: (lang: Lang) => void;
  theme: Theme;
  toggleTheme: () => void;
  href: SiteHref;
}

const SiteEnvContext = createContext<SiteEnv>({
  lang: "en",
  setLang: () => {},
  theme: "light",
  toggleTheme: () => {},
  href: createSiteHref("en"),
});

export function SiteEnvProvider({ value, children }: { value: SiteEnv; children: ReactNode }) {
  return <SiteEnvContext.Provider value={value}>{children}</SiteEnvContext.Provider>;
}

export const useSiteEnv = (): SiteEnv => useContext(SiteEnvContext);
