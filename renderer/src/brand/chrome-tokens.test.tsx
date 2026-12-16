// Unit and integration tests for per-panel chrome colour tokens: WCAG 2.1 AA contrast (>= 4.5:1) across light and
// dark themes for dark, light, grey, red, yellow, white and black inputs; constructable CSSStyleSheet lifecycle
// (attach, theme rewrite, removal, preservation of other adopted sheets, no <style> tags, no root overrides when absent).
import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it } from "vitest";
import type { Boot } from "../schema";
import { boot, fixture, renderPanel } from "../test-utils/render-panel";
import { BRAND_TOKEN_NAMES, clearBrandColor, contrastRatio, parseHexColor, relativeLuminance } from "./brand-tokens";
import {
  CHROME_SELECTOR,
  CHROME_TOKEN_NAMES,
  applyChromeColor,
  authHeroStops,
  chromeTokens,
  clearChromeColor,
  getActiveChromeColor,
} from "./chrome-tokens";

const HASH = String.fromCharCode(35);
const hex = (digits: string) => `${HASH}${digits}`;

const SAMPLE_COLORS = [
  { label: "Dark Doan blue", digits: "0f2a6e" },
  { label: "Doan blue", digits: "1a40a0" },
  { label: "Warehouse teal", digits: "134e4a" },
  { label: "Pale indigo", digits: "e0e7ff" },
  { label: "Mid grey", digits: "808080" },
  { label: "Mid-luminance grey", digits: "787878" },
  { label: "Deep red", digits: "b42318" },
  { label: "Bright yellow", digits: "facc15" },
  { label: "Pure white", digits: "ffffff" },
  { label: "Pure black", digits: "000000" },
] as const;

afterEach(() => {
  window.localStorage.clear();
  delete document.documentElement.dataset.theme;
  document.documentElement.lang = "";
  clearBrandColor();
  clearChromeColor();
});

describe("chromeTokens", () => {
  it.each(SAMPLE_COLORS)(
    "meets WCAG AA (>= 4.5:1) for every frame and hero pair in light and dark themes for $label",
    ({ digits }) => {
      const input = hex(digits);
      const baseRgb = parseHexColor(input)!;

      for (const theme of ["light", "dark"] as const) {
        const tokens = chromeTokens(input, theme);
        expect(tokens).not.toBeNull();
        if (!tokens) continue;

        expect(Object.keys(tokens).sort()).toEqual([...CHROME_TOKEN_NAMES].sort());

        const bg = parseHexColor(tokens["--color-frame-bg"])!;
        const ink = parseHexColor(tokens["--color-frame-ink"])!;
        const ink2 = parseHexColor(tokens["--color-frame-ink-2"])!;
        const ink3 = parseHexColor(tokens["--color-frame-ink-3"])!;
        const ctl = parseHexColor(tokens["--color-frame-ctl"])!;
        const hover = parseHexColor(tokens["--color-frame-hover"])!;
        const curBg = parseHexColor(tokens["--color-frame-cur-bg"])!;
        const curFg = parseHexColor(tokens["--color-frame-cur-fg"])!;
        const curIc = parseHexColor(tokens["--color-frame-cur-ic"])!;
        const curChip = parseHexColor(tokens["--color-frame-cur-chip"])!;
        const nBg = parseHexColor(tokens["--color-frame-n-bg"])!;
        const kbd = parseHexColor(tokens["--color-frame-kbd"])!;
        const avBg = parseHexColor(tokens["--color-frame-av-bg"])!;
        const avFg = parseHexColor(tokens["--color-frame-av-fg"])!;
        const tip = parseHexColor(tokens["--color-frame-tip"])!;
        const tipFg = parseHexColor(tokens["--color-frame-tip-fg"])!;
        const admCur = parseHexColor(tokens["--color-adm-cur"])!;
        const neon = parseHexColor(tokens["--color-neon"])!;
        const heroInk = parseHexColor(tokens["--color-auth-hero-ink"])!;

        // Background rule: light keeps exact hex; dark clamps relative luminance <= 0.02.
        if (theme === "light") {
          expect(tokens["--color-frame-bg"]).toBe(input);
        } else {
          expect(relativeLuminance(bg)).toBeLessThanOrEqual(0.02);
          if (relativeLuminance(baseRgb) <= 0.02) {
            expect(tokens["--color-frame-bg"]).toBe(input);
          }
        }

        // Primary text on background, hover and search/control surfaces.
        expect(contrastRatio(ink, bg)).toBeGreaterThanOrEqual(4.5);
        expect(contrastRatio(ink, hover)).toBeGreaterThanOrEqual(4.5);
        expect(contrastRatio(ink, ctl)).toBeGreaterThanOrEqual(4.5);

        // Secondary text on background, hover, control, count badge and kbd surfaces.
        expect(contrastRatio(ink2, bg)).toBeGreaterThanOrEqual(4.5);
        expect(contrastRatio(ink2, hover)).toBeGreaterThanOrEqual(4.5);
        expect(contrastRatio(ink2, ctl)).toBeGreaterThanOrEqual(4.5);
        expect(contrastRatio(ink2, nBg)).toBeGreaterThanOrEqual(4.5);
        expect(contrastRatio(ink2, kbd)).toBeGreaterThanOrEqual(4.5);

        // Muted text on background, hover and control/search surfaces.
        expect(contrastRatio(ink3, bg)).toBeGreaterThanOrEqual(4.5);
        expect(contrastRatio(ink3, hover)).toBeGreaterThanOrEqual(4.5);
        expect(contrastRatio(ink3, ctl)).toBeGreaterThanOrEqual(4.5);

        // Selected item text, icon and count chip.
        expect(contrastRatio(curFg, curBg)).toBeGreaterThanOrEqual(4.5);
        expect(contrastRatio(curIc, curBg)).toBeGreaterThanOrEqual(4.5);
        expect(contrastRatio(curFg, curChip)).toBeGreaterThanOrEqual(4.5);

        // Selected item inset 1px border and disabled glow.
        expect(tokens["--tino-shadow-frame-cur"]).toMatch(/^inset 0 0 0 1px rgb\(\d+ \d+ \d+ \/ 0\.35\)$/);
        expect(tokens["--background-image-frame-glow"]).toBe("none");

        // Avatar and tooltip invert primary ink and frame background.
        expect(avBg).toEqual(ink);
        expect(avFg).toEqual(bg);
        expect(tip).toEqual(ink);
        expect(tipFg).toEqual(bg);
        expect(contrastRatio(avFg, avBg)).toBeGreaterThanOrEqual(4.5);
        expect(contrastRatio(tipFg, tip)).toBeGreaterThanOrEqual(4.5);

        // Staff badge and env dot accent reach AA on admin pill, control chip and frame background.
        expect(contrastRatio(neon, admCur)).toBeGreaterThanOrEqual(4.5);
        expect(contrastRatio(neon, ctl)).toBeGreaterThanOrEqual(4.5);
        expect(contrastRatio(neon, bg)).toBeGreaterThanOrEqual(4.5);

        // Login AuthHero gradient and ink reach AA on the brightest gradient stop.
        expect(tokens["--background-image-auth-hero"]).toContain("radial-gradient(");
        const [brightestStop] = authHeroStops(baseRgb);
        expect(contrastRatio(heroInk, brightestStop)).toBeGreaterThanOrEqual(4.5);
      }
    },
  );

  it("normalizes uppercase hex digits and rejects invalid inputs", () => {
    const upper = chromeTokens(hex("0F2A6E"), "light");
    expect(upper?.["--color-frame-bg"]).toBe(hex("0f2a6e"));
    expect(chromeTokens(hex("0f2a6e"), "dark")?.["--color-frame-bg"]).toBe(hex("0c225a"));
    expect(chromeTokens(hex("134e4a"), "dark")?.["--color-frame-bg"]).toBe(hex("0b2b29"));
    expect(chromeTokens("", "light")).toBeNull();
    expect(chromeTokens("0f2a6e", "light")).toBeNull();
    expect(chromeTokens(hex("123"), "light")).toBeNull();
    expect(chromeTokens(hex("zzzzzz"), "light")).toBeNull();
    expect(chromeTokens(` ${hex("0f2a6e")} `, "light")).toBeNull();
  });
});

describe("applyChromeColor and App root hook", () => {
  it("leaves adoptedStyleSheets and root styles untouched when Boot has no chrome_color", () => {
    const beforeSheets = [...document.adoptedStyleSheets];
    const view = renderPanel("/admin/login");
    expect(document.adoptedStyleSheets).toEqual(beforeSheets);
    expect(getActiveChromeColor()).toBeUndefined();
    for (const name of CHROME_TOKEN_NAMES) {
      expect(document.documentElement.style.getPropertyValue(name)).toBe("");
    }
    view.unmount();
  });

  it("attaches one unlayered sheet targeting :root and [data-area=admin], preserves other sheets, rewrites on theme toggle, and removes on clear", async () => {
    const user = userEvent.setup();
    const otherSheet = new CSSStyleSheet();
    otherSheet.replaceSync("body { margin: 0; }");
    document.adoptedStyleSheets = [...document.adoptedStyleSheets, otherSheet];
    const baseCount = document.adoptedStyleSheets.length;
    const styleCountBefore = document.head.querySelectorAll("style").length;

    const warehouseBoot = fixture("boot.shop-warehouse-chrome") as Boot;
    const chrome = warehouseBoot.panel.brand.chrome_color!;
    const view = renderPanel("/warehouse/login", [], warehouseBoot);

    expect(document.head.querySelectorAll("style").length).toBe(styleCountBefore);
    expect(document.adoptedStyleSheets.length).toBe(baseCount + 1);
    expect(document.adoptedStyleSheets).toContain(otherSheet);

    const sheet = document.adoptedStyleSheets.find((s) => s !== otherSheet && s.cssRules.length === 1);
    expect(sheet).toBeDefined();
    const lightRule = sheet!.cssRules[0]!.cssText;
    expect(lightRule).not.toContain("@layer");
    expect(lightRule).toContain(CHROME_SELECTOR);
    expect(lightRule).toContain(`--color-frame-bg: ${chrome}`);
    expect(lightRule).toContain("--background-image-frame-glow: none");
    expect(getActiveChromeColor()).toBe(chrome);
    // Brand tokens remain independent and unaffected by chrome sheet.
    expect(document.documentElement.style.getPropertyValue("--color-brand")).toBe(warehouseBoot.panel.brand.color);

    // Toggle light -> dark: same sheet rewritten in place with darkened frame-bg.
    await user.click(screen.getByRole("button", { name: "Đổi giao diện sáng / tối" }));
    expect(document.adoptedStyleSheets.length).toBe(baseCount + 1);
    const darkRule = sheet!.cssRules[0]!.cssText;
    const darkTokens = chromeTokens(chrome, "dark")!;
    expect(darkRule).toContain(`--color-frame-bg: ${darkTokens["--color-frame-bg"]}`);
    expect(darkRule).not.toContain(`--color-frame-bg: ${chrome}`);
    view.unmount();

    // Clearing chrome_color removes only our sheet and leaves other sheets intact.
    applyChromeColor(undefined, "light");
    expect(document.adoptedStyleSheets.length).toBe(baseCount);
    expect(document.adoptedStyleSheets).toContain(otherSheet);
    expect(getActiveChromeColor()).toBeUndefined();
    // Brand tokens stay intact until explicitly cleared.
    expect(BRAND_TOKEN_NAMES.every((n) => document.documentElement.style.getPropertyValue(n) !== "")).toBe(true);

    // Clean up test's extra sheet.
    document.adoptedStyleSheets = document.adoptedStyleSheets.filter((s) => s !== otherSheet);
  });

  it("removes the sheet when chrome_color is invalid", () => {
    const color = hex("0f2a6e");
    const countBefore = document.adoptedStyleSheets.length;
    applyChromeColor(color, "light");
    expect(document.adoptedStyleSheets.length).toBe(countBefore + 1);
    applyChromeColor("not-a-hex", "light");
    expect(document.adoptedStyleSheets.length).toBe(countBefore);
    expect(getActiveChromeColor()).toBeUndefined();
  });

  it("applies chrome sheet on signed-in staff panel without setting inline style attributes on root", async () => {
    const color = hex("0f2a6e");
    const staffBoot: Boot = {
      ...boot,
      panel: {
        ...boot.panel,
        area: "staff",
        brand: { ...boot.panel.brand, chrome_color: color },
      },
    };
    const before = document.adoptedStyleSheets.length;
    const view = renderPanel("/admin", [], staffBoot);
    await screen.findByRole("navigation");
    expect(document.adoptedStyleSheets.length).toBe(before + 1);
    for (const name of CHROME_TOKEN_NAMES) {
      expect(document.documentElement.style.getPropertyValue(name)).toBe("");
    }
    view.unmount();
  });
});
