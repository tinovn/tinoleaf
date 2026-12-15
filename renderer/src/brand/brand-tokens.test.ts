// Unit and integration tests for per-panel brand colour tokens: WCAG 2.1 AA contrast across light and dark
// themes for the five reference colours, CSSOM application without style tags, theme recomputation and cleanup.
import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it } from "vitest";
import type { Boot } from "../schema";
import { boot, renderPanel } from "../test-utils/render-panel";
import {
  BRAND_TOKEN_NAMES,
  applyBrandColor,
  brandTokens,
  clearBrandColor,
  contrastRatio,
  parseHexColor,
  relativeLuminance,
} from "./brand-tokens";
import type { RgbTriplet } from "./leaf-scene-theme";

const HASH = String.fromCharCode(35);
const hex = (digits: string) => `${HASH}${digits}`;
const WHITE: RgbTriplet = [255, 255, 255];
const LIGHT_PANEL: RgbTriplet = [255, 255, 255];
const DARK_PANEL: RgbTriplet = [17, 24, 21];

const SAMPLE_COLORS = [
  { label: "Doan blue", digits: "1a40a0", keepsFill: true },
  { label: "Tino green", digits: "0fc259", keepsFill: false },
  { label: "Bright yellow", digits: "ffd400", keepsFill: false },
  { label: "Pure black", digits: "000000", keepsFill: true },
  { label: "Pure white", digits: "ffffff", keepsFill: false },
] as const;

afterEach(() => {
  window.localStorage.clear();
  delete document.documentElement.dataset.theme;
  document.documentElement.lang = "";
  clearBrandColor();
});

describe("brandTokens", () => {
  it.each(SAMPLE_COLORS)(
    "meets WCAG AA contrast and token invariants in light and dark themes for $label",
    ({ digits, keepsFill }) => {
      const input = hex(digits);
      const baseRgb = parseHexColor(input)!;
      const isBlack = digits === "000000";

      for (const theme of ["light", "dark"] as const) {
        const tokens = brandTokens(input, theme);
        expect(tokens).not.toBeNull();
        if (!tokens) continue;

        expect(Object.keys(tokens).sort()).toEqual([...BRAND_TOKEN_NAMES].sort());
        expect(tokens["--color-brand"]).toBe(input);
        expect(tokens["--color-on-brand"]).toBe(hex("ffffff"));
        expect(tokens["--color-nav-cur-bg"]).toBe(tokens["--color-brand-fill"]);
        expect(tokens["--color-nav-cur-fg"]).toBe(tokens["--color-on-brand"]);
        expect(tokens["--color-nav-cur-ic"]).toBe(tokens["--color-on-brand"]);

        const fillRgb = parseHexColor(tokens["--color-brand-fill"]);
        const fillHoverRgb = parseHexColor(tokens["--color-brand-fill-hover"]);
        const inkRgb = parseHexColor(tokens["--color-brand-ink"]);
        expect(fillRgb).not.toBeNull();
        expect(fillHoverRgb).not.toBeNull();
        expect(inkRgb).not.toBeNull();

        // White text on brand-fill and brand-fill-hover must meet AA >= 4.5:1.
        expect(contrastRatio(WHITE, fillRgb!)).toBeGreaterThanOrEqual(4.5);
        expect(contrastRatio(WHITE, fillHoverRgb!)).toBeGreaterThanOrEqual(4.5);

        // Colours that already meet AA keep their exact hex as brand-fill.
        if (keepsFill) {
          expect(tokens["--color-brand-fill"]).toBe(input);
        } else {
          expect(contrastRatio(WHITE, baseRgb)).toBeLessThan(4.5);
          expect(relativeLuminance(fillRgb!)).toBeLessThan(relativeLuminance(baseRgb));
        }

        // brand-fill-hover is darker than brand-fill (black stays clamped at 0).
        if (isBlack) {
          expect(relativeLuminance(fillHoverRgb!)).toBeLessThanOrEqual(relativeLuminance(fillRgb!));
        } else {
          expect(relativeLuminance(fillHoverRgb!)).toBeLessThan(relativeLuminance(fillRgb!));
        }

        // brand-ink meets AA >= 4.5:1 on the active panel surface.
        const surface = theme === "dark" ? DARK_PANEL : LIGHT_PANEL;
        expect(contrastRatio(inkRgb!, surface)).toBeGreaterThanOrEqual(4.5);

        // brand-50/100/200 and focus-halo match light solid tints vs dark alpha values.
        if (theme === "light") {
          expect(parseHexColor(tokens["--color-brand-50"])).not.toBeNull();
          expect(parseHexColor(tokens["--color-brand-100"])).not.toBeNull();
          expect(parseHexColor(tokens["--color-brand-200"])).not.toBeNull();
          expect(tokens["--color-focus-halo"]).toMatch(/^rgb\(\d+ \d+ \d+ \/ 0\.18\)$/);
        } else {
          expect(tokens["--color-brand-50"]).toBe(`rgb(${baseRgb[0]} ${baseRgb[1]} ${baseRgb[2]} / 0.1)`);
          expect(tokens["--color-brand-100"]).toBe(`rgb(${baseRgb[0]} ${baseRgb[1]} ${baseRgb[2]} / 0.16)`);
          expect(tokens["--color-brand-200"]).toBe(`rgb(${baseRgb[0]} ${baseRgb[1]} ${baseRgb[2]} / 0.32)`);
          expect(tokens["--color-focus-halo"]).toMatch(/^rgb\(\d+ \d+ \d+ \/ 0\.24\)$/);
        }
      }
    },
  );

  it("normalizes uppercase hex digits and rejects invalid inputs", () => {
    const upper = brandTokens(hex("1A40A0"), "light");
    expect(upper?.["--color-brand"]).toBe(hex("1a40a0"));
    expect(brandTokens("", "light")).toBeNull();
    expect(brandTokens("1a40a0", "light")).toBeNull();
    expect(brandTokens(hex("123"), "light")).toBeNull();
    expect(brandTokens(hex("zzzzzz"), "light")).toBeNull();
    expect(brandTokens(` ${hex("1a40a0")} `, "light")).toBeNull();
  });
});

describe("applyBrandColor and App root hook", () => {
  it("leaves root style untouched when Boot has no brand.color", () => {
    renderPanel("/admin/login");
    for (const name of BRAND_TOKEN_NAMES) {
      expect(document.documentElement.style.getPropertyValue(name)).toBe("");
    }
  });

  it("applies tokens via CSSOM on login and signed-in pages, updates on theme toggle, and clears when removed", async () => {
    const user = userEvent.setup();
    const color = hex("1a40a0");
    const brandedBoot: Boot = {
      ...boot,
      panel: {
        ...boot.panel,
        brand: { ...boot.panel.brand, color },
      },
    };

    const styleCountBefore = document.head.querySelectorAll("style").length;
    const loginView = renderPanel("/admin/login", [], brandedBoot);
    expect(document.head.querySelectorAll("style").length).toBe(styleCountBefore);
    expect(document.documentElement.style.getPropertyValue("--color-brand")).toBe(color);
    expect(document.documentElement.style.getPropertyValue("--color-brand-fill")).toBe(color);
    const lightInk = document.documentElement.style.getPropertyValue("--color-brand-ink");
    expect(lightInk).toBe(color);

    // Toggle light -> dark on the login page: dark brand-ink is lightened for dark panel contrast.
    await user.click(screen.getByRole("button", { name: "Đổi giao diện sáng / tối" }));
    const darkInk = document.documentElement.style.getPropertyValue("--color-brand-ink");
    expect(darkInk).not.toBe(lightInk);
    expect(contrastRatio(parseHexColor(darkInk)!, DARK_PANEL)).toBeGreaterThanOrEqual(4.5);
    expect(document.documentElement.style.getPropertyValue("--color-brand-50")).toBe("rgb(26 64 160 / 0.1)");
    loginView.unmount();

    // Signed-in panel shell keeps the brand colour applied, and absent colour removes all tokens.
    const shellView = renderPanel("/admin", [], brandedBoot);
    await screen.findByRole("navigation");
    expect(document.documentElement.style.getPropertyValue("--color-brand-fill")).toBe(color);
    shellView.unmount();

    applyBrandColor(undefined, "light");
    for (const name of BRAND_TOKEN_NAMES) {
      expect(document.documentElement.style.getPropertyValue(name)).toBe("");
    }
  });
});
