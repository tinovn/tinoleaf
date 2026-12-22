// Vitest setup: unmount React trees between tests; jsdom has no scrolling or adoptedStyleSheets.
import { cleanup } from "@testing-library/react";
import { afterEach, beforeAll } from "vitest";
import { loadDateTimePanels } from "./tino-ui";

// Pre-warm the lazy calendar chunk once per worker before per-test timers start so Vite's on-the-fly transform of
// react-day-picker under 90+ parallel workers does not eat into the first focus/click test's 5s timeout.
if (typeof window !== "undefined") {
  beforeAll(async () => {
    await loadDateTimePanels();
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
