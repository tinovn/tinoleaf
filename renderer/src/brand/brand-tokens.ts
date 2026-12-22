// Per-panel brand colour tokens derived from `panel.brand.color` at WCAG 2.1 AA contrast (>= 4.5:1) on both
// light and dark surfaces. Applied via CSSOM (`document.documentElement.style.setProperty`) so CSP stays intact
// and `tino.css` defaults remain untouched when a panel declares no custom colour. No hex literals in source.
import { useEffect } from "react";
import type { Theme } from "../shell/use-theme";
import type { RgbTriplet } from "./leaf-scene-theme";

export const BRAND_TOKEN_NAMES = [
  "--color-brand",
  "--color-brand-hover",
  "--color-brand-ink",
  "--color-brand-fill",
  "--color-brand-fill-hover",
  "--color-on-brand",
  "--color-brand-50",
  "--color-brand-100",
  "--color-brand-200",
  "--color-focus-halo",
  "--color-nav-cur-bg",
  "--color-nav-cur-fg",
  "--color-nav-cur-ic",
] as const;

export type BrandTokenName = (typeof BRAND_TOKEN_NAMES)[number];
export type BrandTokenMap = Record<BrandTokenName, string>;

const HASH_CODE = 35;
const HASH = String.fromCharCode(HASH_CODE);
export const AA_CONTRAST = 4.5;
export const WHITE: RgbTriplet = [255, 255, 255];
export const BLACK: RgbTriplet = [0, 0, 0];
// Matches `--color-panel` in `tino.css`: light rgb(255 255 255), dark rgb(17 24 21).
const LIGHT_PANEL: RgbTriplet = WHITE;
const DARK_PANEL: RgbTriplet = [17, 24, 21];

function clampByte(value: number): number {
  return Math.max(0, Math.min(255, Math.round(value)));
}

/** Parses an exact 6-digit hex colour (`#` + 6 hex digits) into an RGB byte triplet, or null. */
export function parseHexColor(raw: string): RgbTriplet | null {
  if (raw.length !== 7 || raw.charCodeAt(0) !== HASH_CODE) return null;
  const body = raw.slice(1);
  if (!/^[0-9a-f]{6}$/i.test(body)) return null;
  return [parseInt(body.slice(0, 2), 16), parseInt(body.slice(2, 4), 16), parseInt(body.slice(4, 6), 16)];
}

export function toHex([r, g, b]: RgbTriplet): string {
  const byte = (n: number) => clampByte(n).toString(16).padStart(2, "0");
  return `${HASH}${byte(r)}${byte(g)}${byte(b)}`;
}

export function toAlphaRgb([r, g, b]: RgbTriplet, alpha: number): string {
  return `rgb(${clampByte(r)} ${clampByte(g)} ${clampByte(b)} / ${alpha})`;
}

function linearChannel(channel: number): number {
  const s = clampByte(channel) / 255;
  return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
}

/** WCAG 2.1 relative luminance in [0, 1]. */
export function relativeLuminance([r, g, b]: RgbTriplet): number {
  return 0.2126 * linearChannel(r) + 0.7152 * linearChannel(g) + 0.0722 * linearChannel(b);
}

/** WCAG 2.1 contrast ratio in [1, 21]. */
export function contrastRatio(a: RgbTriplet, b: RgbTriplet): number {
  const la = relativeLuminance(a);
  const lb = relativeLuminance(b);
  const lighter = Math.max(la, lb);
  const darker = Math.min(la, lb);
  return (lighter + 0.05) / (darker + 0.05);
}

export function rgbToHsl([r0, g0, b0]: RgbTriplet): [number, number, number] {
  const r = clampByte(r0) / 255;
  const g = clampByte(g0) / 255;
  const b = clampByte(b0) / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h: number;
  if (max === r) h = (g - b) / d + (g < b ? 6 : 0);
  else if (max === g) h = (b - r) / d + 2;
  else h = (r - g) / d + 4;
  return [h / 6, s, l];
}

function hueToChannel(p: number, q: number, rawT: number): number {
  let t = rawT;
  if (t < 0) t += 1;
  if (t > 1) t -= 1;
  if (t < 1 / 6) return p + (q - p) * 6 * t;
  if (t < 1 / 2) return q;
  if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
  return p;
}

export function hslToRgb(h: number, s: number, l: number): RgbTriplet {
  if (s === 0) {
    const gray = clampByte(l * 255);
    return [gray, gray, gray];
  }
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  return [
    clampByte(hueToChannel(p, q, h + 1 / 3) * 255),
    clampByte(hueToChannel(p, q, h) * 255),
    clampByte(hueToChannel(p, q, h - 1 / 3) * 255),
  ];
}

export function mixRgb(a: RgbTriplet, b: RgbTriplet, weightB: number): RgbTriplet {
  const w = Math.max(0, Math.min(1, weightB));
  return [
    clampByte(a[0] + (b[0] - a[0]) * w),
    clampByte(a[1] + (b[1] - a[1]) * w),
    clampByte(a[2] + (b[2] - a[2]) * w),
  ];
}

/** Darkens along HSL lightness just enough to reach `target` contrast against `bg`; keeps `rgb` if already valid. */
export function darkenToContrast(rgb: RgbTriplet, bg: RgbTriplet, target: number): RgbTriplet {
  if (contrastRatio(rgb, bg) >= target) return rgb;
  const [h, s, l0] = rgbToHsl(rgb);
  let lo = 0;
  let hi = l0;
  let best: RgbTriplet = BLACK;
  for (let i = 0; i < 32; i++) {
    const mid = (lo + hi) / 2;
    const candidate = hslToRgb(h, s, mid);
    if (contrastRatio(candidate, bg) >= target) {
      best = candidate;
      lo = mid;
    } else {
      hi = mid;
    }
  }
  return best;
}

/** Lightens along HSL lightness just enough to reach `target` contrast against `bg`; keeps `rgb` if already valid. */
export function lightenToContrast(rgb: RgbTriplet, bg: RgbTriplet, target: number): RgbTriplet {
  if (contrastRatio(rgb, bg) >= target) return rgb;
  const [h, s, l0] = rgbToHsl(rgb);
  let lo = l0;
  let hi = 1;
  let best: RgbTriplet = WHITE;
  for (let i = 0; i < 32; i++) {
    const mid = (lo + hi) / 2;
    const candidate = hslToRgb(h, s, mid);
    if (contrastRatio(candidate, bg) >= target) {
      best = candidate;
      hi = mid;
    } else {
      lo = mid;
    }
  }
  return best;
}

/** Returns a strictly darker shade for hover states (clamped at black when input is already black). */
function darkenStep(rgb: RgbTriplet, factor: number): RgbTriplet {
  if (rgb[0] === 0 && rgb[1] === 0 && rgb[2] === 0) return BLACK;
  const [h, s, l] = rgbToHsl(rgb);
  const candidate = hslToRgb(h, s, Math.max(0, l * factor));
  if (relativeLuminance(candidate) < relativeLuminance(rgb)) return candidate;
  return [Math.max(0, rgb[0] - 1), Math.max(0, rgb[1] - 1), Math.max(0, rgb[2] - 1)];
}

/**
 * Pure derivation of the panel's brand CSS tokens from a 6-digit hex colour and active theme.
 * Returns null if `hex` is not a valid 6-digit `#rrggbb` colour.
 * `inkOnTint` (built-in palettes) darkens light-mode brand text until it also reads on `--color-brand-100`, so a
 * vivid palette colour keeps its fill and charts; panels that set `brand_color` keep the plain card target.
 */
export function brandTokens(hex: string, theme: Theme, inkOnTint = false): BrandTokenMap | null {
  const base = parseHexColor(hex);
  if (!base) return null;

  const brand = toHex(base);
  const brandHover = toHex(darkenStep(base, 0.91));
  const fillRgb = darkenToContrast(base, WHITE, AA_CONTRAST);
  const fillHoverRgb = darkenStep(fillRgb, 0.85);
  const tint100 = mixRgb(WHITE, base, 0.16);
  const inkRgb =
    theme === "dark"
      ? lightenToContrast(base, DARK_PANEL, AA_CONTRAST)
      : darkenToContrast(base, inkOnTint ? tint100 : LIGHT_PANEL, AA_CONTRAST);

  const brandFill = toHex(fillRgb);
  const brandFillHover = toHex(fillHoverRgb);
  const brandInk = toHex(inkRgb);
  const onBrand = toHex(WHITE);

  const brand50 = theme === "dark" ? toAlphaRgb(base, 0.1) : toHex(mixRgb(WHITE, base, 0.08));
  const brand100 = theme === "dark" ? toAlphaRgb(base, 0.16) : toHex(tint100);
  const brand200 = theme === "dark" ? toAlphaRgb(base, 0.32) : toHex(mixRgb(WHITE, base, 0.3));
  const focusHalo = toAlphaRgb(inkRgb, theme === "dark" ? 0.24 : 0.18);

  return {
    "--color-brand": brand,
    "--color-brand-hover": brandHover,
    "--color-brand-ink": brandInk,
    "--color-brand-fill": brandFill,
    "--color-brand-fill-hover": brandFillHover,
    "--color-on-brand": onBrand,
    "--color-brand-50": brand50,
    "--color-brand-100": brand100,
    "--color-brand-200": brand200,
    "--color-focus-halo": focusHalo,
    "--color-nav-cur-bg": brandFill,
    "--color-nav-cur-fg": onBrand,
    "--color-nav-cur-ic": onBrand,
  };
}

/** Removes any custom brand tokens previously written to `root`, restoring `tino.css` defaults. */
export function clearBrandColor(root: HTMLElement = document.documentElement): void {
  for (const name of BRAND_TOKEN_NAMES) {
    if (root.style.getPropertyValue(name)) {
      root.style.removeProperty(name);
    }
  }
}

/** Applies derived brand tokens to `root` via CSSOM, or removes them when `color` is absent or invalid. */
export function applyBrandColor(
  color: string | undefined,
  theme: Theme,
  root: HTMLElement = document.documentElement,
  inkOnTint = false,
): void {
  const tokens = color ? brandTokens(color, theme, inkOnTint) : null;
  if (!tokens) {
    clearBrandColor(root);
    return;
  }
  for (const name of BRAND_TOKEN_NAMES) {
    root.style.setProperty(name, tokens[name]);
  }
}

/** Keeps the root element's brand tokens in sync with the panel's `brand.color` and active theme. */
export function useBrandColor(color: string | undefined, theme: Theme): void {
  useEffect(() => {
    applyBrandColor(color, theme);
  }, [color, theme]);
}
