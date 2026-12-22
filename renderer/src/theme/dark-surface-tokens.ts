// Palette-tinted dark surfaces for the 7 non-leaf built-in palettes (schema/v1 1.18).
// Keeps the exact HSL lightness of each dark surface token in `tino.css`, shifts hue to the active palette's
// primary hue at gentle saturation (~12–18% for chromatic palettes, lower for slate) so surfaces read as
// hue-tinted near-black rather than coloured slabs. Never runs in light mode, for `leaf`, or for panels that
// declare only `brand_color`/`chrome_color` without a palette. No hex literals in source.
import { hslToRgb, relativeLuminance, rgbToHsl, toHex } from "../brand/brand-tokens";
import type { RgbTriplet } from "../brand/leaf-scene-theme";
import type { Palette } from "../schema";
import type { Theme } from "../shell/use-theme";
import { getPaletteSpec, isKnownPalette } from "./palettes";

export const DARK_SURFACE_TOKEN_NAMES = [
  "--color-canvas",
  "--color-panel",
  "--color-panel-2",
  "--color-panel-3",
  "--color-line",
  "--color-line-2",
  "--color-line-strong",
  "--color-off-bg",
  "--color-nav-hover",
  "--tino-shadow-card",
  "--tino-shadow-ctl",
  "--tino-shadow-pop",
  "--tino-shadow-hero-ring",
] as const;

export type DarkSurfaceTokenName = (typeof DARK_SURFACE_TOKEN_NAMES)[number];
export type DarkSurfaceTokenMap = Record<DarkSurfaceTokenName, string>;

// Exact dark-theme surface RGB triplets from `renderer/src/tino-ui/tino.css`.
export const ORIG_DARK_CANVAS: RgbTriplet = [9, 13, 11];
export const ORIG_DARK_PANEL: RgbTriplet = [17, 24, 21];
export const ORIG_DARK_PANEL_2: RgbTriplet = [22, 31, 27];
export const ORIG_DARK_PANEL_3: RgbTriplet = [28, 38, 33];
export const ORIG_DARK_LINE: RgbTriplet = [34, 44, 39];
export const ORIG_DARK_LINE_2: RgbTriplet = [51, 64, 58];
export const ORIG_DARK_LINE_STRONG: RgbTriplet = [95, 109, 102];

const CHROMATIC_SAT_REF = 0.65;

/**
 * Shifts `orig` to `hue` at the original HSL lightness with gentle saturation scaled by `satScale`.
 * If rounding pushes relative luminance slightly above `orig`, steps HSL lightness down by the smallest
 * increment needed so every light foreground token keeps at least its original `tino.css` contrast.
 */
function tintSurface(orig: RgbTriplet, hue: number, satScale: number): RgbTriplet {
  const [, origSat, origLum] = rgbToHsl(orig);
  const sat = origSat * satScale;
  const maxRelLum = relativeLuminance(orig);
  let candidate = hslToRgb(hue, sat, origLum);
  if (relativeLuminance(candidate) <= maxRelLum) return candidate;
  let lo = 0;
  let hi = origLum;
  let best = hslToRgb(hue, sat, 0);
  for (let i = 0; i < 20; i++) {
    const mid = (lo + hi) / 2;
    const rgb = hslToRgb(hue, sat, mid);
    if (relativeLuminance(rgb) <= maxRelLum) {
      best = rgb;
      lo = mid;
    } else {
      hi = mid;
    }
  }
  candidate = best;
  return candidate;
}

/**
 * Pure derivation of the 13 dark-surface CSS tokens for a built-in non-leaf palette.
 * Returns null in light mode, for `leaf`, or when `palette` is undefined / unknown.
 */
export function darkSurfaceTokens(palette: Palette | undefined, theme: Theme): DarkSurfaceTokenMap | null {
  if (theme !== "dark" || !palette || palette === "leaf" || !isKnownPalette(palette)) return null;
  const spec = getPaletteSpec(palette);
  if (!spec.brand) return null;

  const [hue, brandSat] = rgbToHsl(spec.brand);
  // Chromatic palettes keep the exact subtle 12–18% saturation profile of tino.css; low-saturation slate stays subtler.
  const satScale = Math.min(1, brandSat / CHROMATIC_SAT_REF);

  const canvas = toHex(tintSurface(ORIG_DARK_CANVAS, hue, satScale));
  const panel = toHex(tintSurface(ORIG_DARK_PANEL, hue, satScale));
  const panel2 = toHex(tintSurface(ORIG_DARK_PANEL_2, hue, satScale));
  const panel3 = toHex(tintSurface(ORIG_DARK_PANEL_3, hue, satScale));
  const line = toHex(tintSurface(ORIG_DARK_LINE, hue, satScale));
  const line2 = toHex(tintSurface(ORIG_DARK_LINE_2, hue, satScale));
  const lineStrong = toHex(tintSurface(ORIG_DARK_LINE_STRONG, hue, satScale));

  return {
    "--color-canvas": canvas,
    "--color-panel": panel,
    "--color-panel-2": panel2,
    "--color-panel-3": panel3,
    "--color-line": line,
    "--color-line-2": line2,
    "--color-line-strong": lineStrong,
    "--color-off-bg": panel3,
    "--color-nav-hover": panel2,
    "--tino-shadow-card": `0 0 0 1px ${line}`,
    "--tino-shadow-ctl": `0 0 0 1px ${line2}`,
    "--tino-shadow-pop": `0 0 0 1px ${line2}, 0 18px 44px -12px rgb(0 0 0 / 0.6)`,
    "--tino-shadow-hero-ring": `0 0 0 1px ${line}`,
  };
}

/** Removes any dark-surface overrides previously written to `root`, restoring `tino.css` defaults. */
export function clearDarkSurfaceTint(root: HTMLElement = document.documentElement): void {
  for (const name of DARK_SURFACE_TOKEN_NAMES) {
    if (root.style.getPropertyValue(name)) {
      root.style.removeProperty(name);
    }
  }
}

/** Applies palette-tinted dark surface tokens to `root` via CSSOM, or removes them when not applicable. */
export function applyDarkSurfaceTint(
  palette: Palette | undefined,
  theme: Theme,
  root: HTMLElement = document.documentElement,
): void {
  const tokens = darkSurfaceTokens(palette, theme);
  if (!tokens) {
    clearDarkSurfaceTint(root);
    return;
  }
  for (const name of DARK_SURFACE_TOKEN_NAMES) {
    root.style.setProperty(name, tokens[name]);
  }
}
