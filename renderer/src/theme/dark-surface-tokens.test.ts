// Unit tests for palette-tinted dark surfaces (schema/v1 1.18):
// - Active ONLY in dark mode for the 7 non-leaf palettes; returns null in light mode, for `leaf`, and without a palette.
// - Never overrides text colours or status colours; clears cleanly when switching to light, leaf, or default.
// - Preserves panel vs canvas visual separation matching `tino.css`.
// - Verifies WCAG 2.1 AA (>= 4.5:1) for ink, ink-2, ink-3, brand-ink, ok, warn, bad, info on all 4 tinted dark
//   surfaces (`canvas`, `panel`, `panel-2`, `panel-3`); where the original `tino.css` dark baseline is already below
//   4.5:1 (e.g. `brand-ink` on `panel-2`/`panel-3` computed against `DARK_PANEL`, or `ink-3` on `panel-3`), asserts the
//   tinted surface never falls below the original `tino.css` contrast.
import { afterEach, describe, expect, it } from "vitest";
import { brandTokens, contrastRatio, parseHexColor, relativeLuminance } from "../brand/brand-tokens";
import type { RgbTriplet } from "../brand/leaf-scene-theme";
import { clearAppearance, applyAppearance, resolveAppearance } from "./appearance";
import {
  DARK_SURFACE_TOKEN_NAMES,
  ORIG_DARK_CANVAS,
  ORIG_DARK_PANEL,
  ORIG_DARK_PANEL_2,
  ORIG_DARK_PANEL_3,
  darkSurfaceTokens,
} from "./dark-surface-tokens";
import { PALETTES, resolvePaletteColors } from "./palettes";

// Exact dark-mode text and status RGB triplets from `renderer/src/tino-ui/tino.css`.
const DARK_INK: RgbTriplet = [233, 240, 236];
const DARK_INK_2: RgbTriplet = [188, 200, 193];
const DARK_INK_3: RgbTriplet = [147, 160, 153];
const DARK_OK: RgbTriplet = [79, 210, 131];
const DARK_WARN: RgbTriplet = [242, 181, 82];
const DARK_BAD: RgbTriplet = [255, 138, 126];
const DARK_INFO: RgbTriplet = [139, 177, 255];

const FIXED_FOREGROUNDS: ReadonlyArray<readonly [string, RgbTriplet]> = [
  ["ink", DARK_INK],
  ["ink-2", DARK_INK_2],
  ["ink-3", DARK_INK_3],
  ["ok", DARK_OK],
  ["warn", DARK_WARN],
  ["bad", DARK_BAD],
  ["info", DARK_INFO],
];

const ORIG_SURFACES: ReadonlyArray<readonly [string, keyof NonNullable<ReturnType<typeof darkSurfaceTokens>>, RgbTriplet]> = [
  ["canvas", "--color-canvas", ORIG_DARK_CANVAS],
  ["panel", "--color-panel", ORIG_DARK_PANEL],
  ["panel-2", "--color-panel-2", ORIG_DARK_PANEL_2],
  ["panel-3", "--color-panel-3", ORIG_DARK_PANEL_3],
];

afterEach(() => {
  clearAppearance();
});

describe("darkSurfaceTokens", () => {
  it("returns null in light mode, for leaf, and when palette is undefined", () => {
    expect(darkSurfaceTokens("ocean", "light")).toBeNull();
    expect(darkSurfaceTokens("leaf", "dark")).toBeNull();
    expect(darkSurfaceTokens(undefined, "dark")).toBeNull();
  });

  it("never overrides text or semantic status tokens", () => {
    for (const forbidden of [
      "--color-ink",
      "--color-ink-2",
      "--color-ink-3",
      "--color-ok",
      "--color-warn",
      "--color-bad",
      "--color-info",
    ]) {
      expect(DARK_SURFACE_TOKEN_NAMES).not.toContain(forbidden);
    }
  });

  it.each(PALETTES.filter((p) => p.key !== "leaf"))(
    "palette `$key`: meets AA contrast (>= 4.5:1 or >= tino.css baseline) on all 4 tinted dark surfaces and keeps panel separated from canvas",
    (spec) => {
      const tokens = darkSurfaceTokens(spec.key, "dark");
      expect(tokens).not.toBeNull();
      if (!tokens) return;

      expect(Object.keys(tokens).sort()).toEqual([...DARK_SURFACE_TOKEN_NAMES].sort());

      const colors = resolvePaletteColors(spec.key, { name: "Shop" });
      const brand = brandTokens(colors.brand!, "dark")!;
      const brandInk = parseHexColor(brand["--color-brand-ink"])!;

      const canvasRgb = parseHexColor(tokens["--color-canvas"])!;
      const panelRgb = parseHexColor(tokens["--color-panel"])!;
      const panel2Rgb = parseHexColor(tokens["--color-panel-2"])!;
      const panel3Rgb = parseHexColor(tokens["--color-panel-3"])!;

      // Panel stays visually lighter than canvas, and panel-2/panel-3 step up monotonically just like tino.css.
      expect(relativeLuminance(panelRgb)).toBeGreaterThan(relativeLuminance(canvasRgb));
      expect(relativeLuminance(panel2Rgb)).toBeGreaterThan(relativeLuminance(panelRgb));
      expect(relativeLuminance(panel3Rgb)).toBeGreaterThan(relativeLuminance(panel2Rgb));
      expect(contrastRatio(panelRgb, canvasRgb)).toBeGreaterThanOrEqual(
        contrastRatio(ORIG_DARK_PANEL, ORIG_DARK_CANVAS) - 0.03,
      );

      // Fixed text & status foregrounds on all 4 tinted surfaces.
      for (const [, fgRgb] of FIXED_FOREGROUNDS) {
        for (const [, tokenName, origSurf] of ORIG_SURFACES) {
          const tintedSurf = parseHexColor(tokens[tokenName])!;
          const baseline = contrastRatio(fgRgb, origSurf);
          const actual = contrastRatio(fgRgb, tintedSurf);
          if (baseline >= 4.5) {
            expect(actual).toBeGreaterThanOrEqual(4.5);
          } else {
            // Original tino.css baseline is below 4.5 on this surface (never lower than baseline).
            expect(actual).toBeGreaterThanOrEqual(baseline);
          }
        }
      }

      // Palette brand-ink on canvas & panel must meet >= 4.5:1; on panel-2 & panel-3 (where brand-tokens.ts
      // targets DARK_PANEL = 4.5:1, so baseline on lighter panel-2/panel-3 is ~4.1–4.3), never lower than baseline.
      for (const [, tokenName, origSurf] of ORIG_SURFACES) {
        const tintedSurf = parseHexColor(tokens[tokenName])!;
        const baseline = contrastRatio(brandInk, origSurf);
        const actual = contrastRatio(brandInk, tintedSurf);
        if (baseline >= 4.5) {
          expect(actual).toBeGreaterThanOrEqual(4.5);
        } else {
          expect(actual).toBeGreaterThanOrEqual(baseline);
        }
      }
    },
  );

  it("clears dark surface overrides on light mode, leaf, or brand_color/chrome_color-only panels", () => {
    const HASH = String.fromCharCode(35);
    const panelWithChoice = {
      id: "admin",
      path: "/admin",
      brand: { name: "Shop" },
      appearance: { user_choice: true as const },
      locale: "vi" as const,
      timezone: "Asia/Ho_Chi_Minh",
    };

    // Dark + ocean writes all 13 dark surface tokens.
    applyAppearance(resolveAppearance(panelWithChoice, { palette: "ocean" }, false), "dark");
    for (const name of DARK_SURFACE_TOKEN_NAMES) {
      expect(document.documentElement.style.getPropertyValue(name)).not.toBe("");
    }

    // Switching to light removes all dark-surface tokens (--tino-shadow-hero-ring returns to applyHeroColor's light value).
    applyAppearance(resolveAppearance(panelWithChoice, { palette: "ocean" }, false), "light");
    for (const name of DARK_SURFACE_TOKEN_NAMES) {
      if (name === "--tino-shadow-hero-ring") {
        expect(document.documentElement.style.getPropertyValue(name)).toBe("0 0 0 0 transparent");
      } else {
        expect(document.documentElement.style.getPropertyValue(name)).toBe("");
      }
    }

    // Re-apply dark + ocean, then switch to leaf -> removes all 13 tokens.
    applyAppearance(resolveAppearance(panelWithChoice, { palette: "ocean" }, false), "dark");
    applyAppearance(resolveAppearance(panelWithChoice, { palette: "leaf" }, false), "dark");
    for (const name of DARK_SURFACE_TOKEN_NAMES) {
      expect(document.documentElement.style.getPropertyValue(name)).toBe("");
    }

    // Brand-only panel (brand_color + chrome_color, no palette) in dark mode writes ZERO dark-surface canvas/panel overrides
    // while keeping applyHeroColor's --tino-shadow-hero-ring intact.
    const brandedPanel = {
      id: "warehouse",
      path: "/warehouse",
      brand: { name: "Bếp & Kho", color: `${HASH}0f766e`, chrome_color: `${HASH}134e4a` },
      locale: "vi" as const,
      timezone: "Asia/Ho_Chi_Minh",
    };
    applyAppearance(resolveAppearance(brandedPanel, {}, false), "dark");
    expect(document.documentElement.style.getPropertyValue("--color-canvas")).toBe("");
    expect(document.documentElement.style.getPropertyValue("--color-panel")).toBe("");
    expect(document.documentElement.style.getPropertyValue("--tino-shadow-hero-ring")).not.toBe("");
  });
});
