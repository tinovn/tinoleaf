// Vitest setup: unmount React trees between tests; jsdom has no scrolling or adoptedStyleSheets.
import { cleanup, configure } from "@testing-library/react";
import { afterEach } from "vitest";

// `findBy…` and `waitFor` return as soon as they succeed; the default 1 s is too short on a busy machine.
// `testTimeout` in vite.config.ts stays above this.
configure({ asyncUtilTimeout: 5000 });
afterEach(cleanup);
if (typeof window !== "undefined") window.scrollTo = () => {};
if (typeof document !== "undefined" && (document as { adoptedStyleSheets?: unknown }).adoptedStyleSheets === undefined) {
  Object.defineProperty(document, "adoptedStyleSheets", {
    configurable: true,
    writable: true,
    value: [],
  });
}
