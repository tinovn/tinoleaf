// Vitest setup: unmount React trees between tests; jsdom has no scrolling or adoptedStyleSheets.
import { cleanup } from "@testing-library/react";
import { afterEach } from "vitest";

afterEach(cleanup);
if (typeof window !== "undefined") window.scrollTo = () => {};
if (typeof document !== "undefined" && (document as { adoptedStyleSheets?: unknown }).adoptedStyleSheets === undefined) {
  Object.defineProperty(document, "adoptedStyleSheets", {
    configurable: true,
    writable: true,
    value: [],
  });
}
