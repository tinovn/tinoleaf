// Runtime locale dictionary registry: Vietnamese is bundled eagerly (default panel locale), while English
// (`../lazy/locale-en`) loads on demand. Direct static imports of `./en` (such as Next.js docs showcases or
// unit tests) also register English synchronously via `registerLocaleText`.
import type { Labels } from "../tino-ui";
import { createLazyLoader } from "../lazy/chunk-loader";
import type { Locale } from "../schema";
import { vi, type Text } from "./vi";

const texts: Partial<Record<Locale, Text>> = { vi };
const uiLabels: Partial<Record<Locale, Labels>> = {};

const defaultEnLoader = createLazyLoader(() => import("../lazy/locale-en"));
let activeEnLoader = defaultEnLoader;

export function registerLocaleText(locale: Locale, text: Text): void {
  texts[locale] = text;
}

export function registerLocaleUiLabels(locale: Locale, labels: Labels): void {
  uiLabels[locale] = labels;
}

export function getLocaleText(locale: Locale): Text {
  return texts[locale] ?? vi;
}

export function getLocaleUiLabels(locale: Locale): Labels | undefined {
  return locale === "vi" ? undefined : uiLabels[locale];
}

export function isLocaleLoaded(locale: Locale): boolean {
  if (locale === "vi") return true;
  return texts[locale] !== undefined && uiLabels[locale] !== undefined;
}

export async function ensureLocaleLoaded(locale: Locale): Promise<void> {
  if (isLocaleLoaded(locale)) return;
  if (locale === "en") {
    const mod = await activeEnLoader.load();
    registerLocaleText("en", mod.en);
    registerLocaleUiLabels("en", mod.labelsEn);
  }
}

/** Test hook: swaps or resets the English locale loader to simulate offline / 404 chunk failures. */
export function setEnLocaleLoaderForTests(
  custom: ReturnType<typeof createLazyLoader<{ en: Text; labelsEn: Labels }>> | null,
): void {
  if (custom) {
    delete texts.en;
    delete uiLabels.en;
    activeEnLoader = custom;
  } else {
    activeEnLoader = defaultEnLoader;
  }
}
