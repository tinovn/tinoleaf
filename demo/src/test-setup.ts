// Vitest setup for @tinoleaf/demo: clean up React trees and stub scrollTo / adoptedStyleSheets for jsdom.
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
