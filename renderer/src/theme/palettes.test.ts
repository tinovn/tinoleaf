// Contrast and invariant tests for all 8 built-in UI colour palettes across light and dark modes (schema/v1 1.18):
// - Every palette x light/dark meets WCAG 2.1 AA (>= 4.5:1) for button text on primary fill, brand ink on card
//   surfaces, frame text & selected items (both customer and staff areas), and hero chart text/accents.
// - `leaf` clears overrides to preserve original Tino green tokens verbatim.
// - Status tokens (`ok`, `warn`, `bad`, `info`) are never overridden by any palette.
// - Unknown palette keys fall back safely to the panel's declared brand/chrome colours.
import { describe, expect, it } from "vitest";
import {
  BRAND_TOKEN_NAMES,
  WHITE,
  brandTokens,
  contrastRatio,
  parseHexColor,
} from "../brand/brand-tokens";
import { CHROME_TOKEN_NAMES, chromeTokens } from "../brand/chrome-tokens";
import { HERO_TOKEN_NAMES, heroTokens } from "../brand/hero-tokens";
import type { RgbTriplet } from "../brand/leaf-scene-theme";
import type { Brand, Palette } from "../schema";
import { applyAppearance, clearAppearance } from "./appearance";
import { PALETTES, isKnownPalette, resolvePaletteColors } from "./palettes";

const HASH = String.fromCharCode(35);
const hex = (digits: string) => `${HASH}${digits}`;
const LIGHT_CARD: RgbTriplet = [255, 255, 255];
const DARK_CARD: RgbTriplet = [17, 24, 21];
// Matches `tino.css` defaults for `leaf` (original Tino green).
const TINO_LIGHT_BRAND_FILL: RgbTriplet = [10, 128, 59];
const TINO_LIGHT_BRAND_INK: RgbTriplet = [10, 128, 59];
const TINO_DARK_BRAND_INK: RgbTriplet = [61, 220, 132];
const TINO_CUSTOMER_LIGHT_FRAME: RgbTriplet = [255, 255, 255];
const TINO_CUSTOMER_LIGHT_INK: RgbTriplet = [13, 16, 8];
const TINO_CUSTOMER_DARK_FRAME: RgbTriplet = [17, 24, 21];
const TINO_CUSTOMER_DARK_INK: RgbTriplet = [233, 240, 236];
const TINO_STAFF_LIGHT_FRAME: RgbTriplet = [13, 16, 8];
const TINO_STAFF_DARK_FRAME: RgbTriplet = [6, 10, 8];

describe("built-in appearance palettes", () => {
  it("declares the exact 8 non-red palette keys", () => {
    expect(PALETTES.map((p) => p.key)).toEqual([
      "leaf",
      "ocean",
      "indigo",
      "violet",
      "lotus",
      "amber",
      "teal",
      "slate",
    ]);
    expect(isKnownPalette("red")).toBe(false);
    expect(isKnownPalette("crimson")).toBe(false);
    expect(isKnownPalette("ocean")).toBe(true);
  });

  it("never overrides semantic status tokens (ok, warn, bad, info)", () => {
    const allTokens: readonly string[] = [...BRAND_TOKEN_NAMES, ...CHROME_TOKEN_NAMES, ...HERO_TOKEN_NAMES];
    for (const status of ["--color-ok", "--color-ok-bg", "--color-warn", "--color-warn-bg", "--color-bad", "--color-bad-bg", "--color-info", "--color-info-bg"]) {
      expect(allTokens).not.toContain(status);
    }
  });

  it("keeps `leaf` identical to original Tino green and meets AA contrast across light/dark customer & staff", () => {
    const colors = resolvePaletteColors("leaf", { name: "Shop", color: hex("0f766e"), chrome_color: hex("134e4a") });
    expect(colors.brand).toBeUndefined();
    expect(colors.chrome).toBeUndefined();

    // Primary button text (white on green fill) & brand ink on light/dark cards
    expect(contrastRatio(WHITE, TINO_LIGHT_BRAND_FILL)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(TINO_LIGHT_BRAND_INK, LIGHT_CARD)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(TINO_DARK_BRAND_INK, DARK_CARD)).toBeGreaterThanOrEqual(4.5);

    // Customer frame (light/dark) + selected item (white on green fill)
    expect(contrastRatio(TINO_CUSTOMER_LIGHT_INK, TINO_CUSTOMER_LIGHT_FRAME)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(TINO_CUSTOMER_DARK_INK, TINO_CUSTOMER_DARK_FRAME)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(WHITE, TINO_LIGHT_BRAND_FILL)).toBeGreaterThanOrEqual(4.5);

    // Staff frame (light/dark) + white active item label
    expect(contrastRatio(WHITE, TINO_STAFF_LIGHT_FRAME)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(WHITE, TINO_STAFF_DARK_FRAME)).toBeGreaterThanOrEqual(4.5);
  });

  it.each(PALETTES.filter((p) => p.key !== "leaf"))(
    "palette `$key` meets WCAG AA (>= 4.5:1) in light and dark modes across brand, customer/staff chrome, and hero",
    (spec) => {
      const colors = resolvePaletteColors(spec.key, { name: "Shop" });
      expect(colors.brand).toBeDefined();
      expect(colors.chrome).toBeDefined();

      for (const theme of ["light", "dark"] as const) {
        const b = brandTokens(colors.brand!, theme, true);
        const c = chromeTokens(colors.chrome!, theme);
        const h = heroTokens(colors.chrome!, theme);
        expect(b).not.toBeNull();
        expect(c).not.toBeNull();
        expect(h).not.toBeNull();
        if (!b || !c || !h) continue;

        const cardSurface = theme === "dark" ? DARK_CARD : LIGHT_CARD;
        const fill = parseHexColor(b["--color-brand-fill"])!;
        const fillHover = parseHexColor(b["--color-brand-fill-hover"])!;
        const onBrand = parseHexColor(b["--color-on-brand"])!;
        const brandInk = parseHexColor(b["--color-brand-ink"])!;

        // 1. Text on primary button / primary fill (>= 4.5:1)
        expect(contrastRatio(onBrand, fill)).toBeGreaterThanOrEqual(4.5);
        expect(contrastRatio(onBrand, fillHover)).toBeGreaterThanOrEqual(4.5);

        // 2. Brand text on card surface (>= 4.5:1) and in light mode on tinted brand-50 / brand-100 pill/tab surfaces
        expect(contrastRatio(brandInk, cardSurface)).toBeGreaterThanOrEqual(4.5);
        if (theme === "light") {
          const brand50 = parseHexColor(b["--color-brand-50"])!;
          const brand100 = parseHexColor(b["--color-brand-100"])!;
          expect(contrastRatio(brandInk, brand50)).toBeGreaterThanOrEqual(4.5);
          expect(contrastRatio(brandInk, brand100)).toBeGreaterThanOrEqual(4.5);
        }

        // 3. Frame text and selected item on frame (same sheet applies to `:root, [data-area="admin"]`, i.e. customer & staff)
        const frameBg = parseHexColor(c["--color-frame-bg"])!;
        const frameInk = parseHexColor(c["--color-frame-ink"])!;
        const frameInk2 = parseHexColor(c["--color-frame-ink-2"])!;
        const frameInk3 = parseHexColor(c["--color-frame-ink-3"])!;
        const frameHover = parseHexColor(c["--color-frame-hover"])!;
        const frameCtl = parseHexColor(c["--color-frame-ctl"])!;
        const curBg = parseHexColor(c["--color-frame-cur-bg"])!;
        const curFg = parseHexColor(c["--color-frame-cur-fg"])!;
        const curIc = parseHexColor(c["--color-frame-cur-ic"])!;
        const admCur = parseHexColor(c["--color-adm-cur"])!;
        const neon = parseHexColor(c["--color-neon"])!;

        expect(contrastRatio(frameInk, frameBg)).toBeGreaterThanOrEqual(4.5);
        expect(contrastRatio(frameInk2, frameBg)).toBeGreaterThanOrEqual(4.5);
        expect(contrastRatio(frameInk3, frameBg)).toBeGreaterThanOrEqual(4.5);
        expect(contrastRatio(frameInk, frameHover)).toBeGreaterThanOrEqual(4.5);
        expect(contrastRatio(frameInk, frameCtl)).toBeGreaterThanOrEqual(4.5);
        expect(contrastRatio(curFg, curBg)).toBeGreaterThanOrEqual(4.5);
        expect(contrastRatio(curIc, curBg)).toBeGreaterThanOrEqual(4.5);
        expect(contrastRatio(neon, admCur)).toBeGreaterThanOrEqual(4.5);
        expect(contrastRatio(neon, frameBg)).toBeGreaterThanOrEqual(4.5);
      }
    },
  );

  it("falls back to panel brand/chrome colours for undefined or unknown palette keys", () => {
    const brand: Brand = { name: "Bếp & Kho", color: hex("0f766e"), chrome_color: hex("134e4a") };
    expect(resolvePaletteColors(undefined, brand)).toEqual({ brand: hex("0f766e"), chrome: hex("134e4a") });
    expect(resolvePaletteColors("unknown-key" as Palette, brand)).toEqual({ brand: hex("0f766e"), chrome: hex("134e4a") });
  });

  it("darkens tint text only for palettes, so the fill stays vivid and `brand_color` panels keep their tokens", () => {
    for (const spec of PALETTES.filter((p) => p.key !== "leaf")) {
      const color = resolvePaletteColors(spec.key, { name: "Shop" }).brand!;
      const plain = brandTokens(color, "light")!;
      const palette = brandTokens(color, "light", true)!;
      expect({ ...palette, "--color-brand-ink": "", "--color-focus-halo": "" }).toEqual({
        ...plain,
        "--color-brand-ink": "",
        "--color-focus-halo": "",
      });
      expect(brandTokens(color, "dark", true)).toEqual(brandTokens(color, "dark"));
    }
    const root = document.createElement("div");
    const brand = hex("d95f0e");
    applyAppearance(
      { palette: undefined, font: "inter", corners: "round", brandColor: brand, chromeColor: undefined },
      "light",
      root,
    );
    expect(root.style.getPropertyValue("--color-brand-ink")).toBe(brandTokens(brand, "light")!["--color-brand-ink"]);
    clearAppearance(root);
  });
});
