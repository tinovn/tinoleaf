// Vitest setup: unmount React trees between tests; jsdom has no scrolling or adoptedStyleSheets.
import { cleanup } from "@testing-library/react";
import { afterEach, beforeAll } from "vitest";
import { ensureLocaleLoaded } from "./i18n/registry";
import { loadDateTimePanels } from "./tino-ui";

// Pre-warm lazy calendar and English dictionary once per jsdom worker before per-test timers start.
if (typeof window !== "undefined") {
  beforeAll(async () => {
    await Promise.all([loadDateTimePanels(), ensureLocaleLoaded("en")]);
  });
}
afterEach(cleanup);
if (typeof window !== "undefined") window.scrollTo = () => {};
if (typeof document !== "undefined" && (document as { adoptedStyleSheets?: unknown }).adoptedStyleSheets === undefined) {
  Object.defineProperty(document, "adoptedStyleSheets", {
    configurable: true,
    writable: true,
    value: [],
  });
}
