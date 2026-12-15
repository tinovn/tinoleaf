"use client";
// Languages of the site: English at `/`, Vietnamese at `/vi`. Labels of tino-ui components follow the page.
import { labelsEn, labelsVi, type Labels } from "@tino/ui";
import { useSiteEnv } from "./env";

export type Lang = "vi" | "en";

/** Text in both languages; `code` in backticks is drawn as a <code> element. */
export interface Text {
  en: string;
  vi: string;
}

export const useLang = (): Lang => useSiteEnv().lang;
export const uiLabels = (lang: Lang): Labels => (lang === "en" ? labelsEn : labelsVi);
