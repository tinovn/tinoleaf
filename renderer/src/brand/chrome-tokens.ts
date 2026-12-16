// Per-panel frame (sidebar + topbar + login hero) colour tokens derived from `panel.brand.chrome_color` at
// WCAG 2.1 AA contrast (>= 4.5:1) in both light and dark themes. Applied through a single unlayered constructable
// CSSStyleSheet in `document.adoptedStyleSheets` targeting `:root, [data-area="admin"]` so CSP stays intact and
// `tino.css` defaults remain untouched when `chrome_color` is absent. No hex literals in source.
import { useEffect } from "react";
import type { Theme } from "../shell/use-theme";
import {
  AA_CONTRAST,
  BLACK,
  WHITE,
  contrastRatio,
  darkenToContrast,
  hslToRgb,
  lightenToContrast,
  mixRgb,
  parseHexColor,
  relativeLuminance,
  rgbToHsl,
  toAlphaRgb,
  toHex,
} from "./brand-tokens";
import type { ChromeLeafColors, ChromeLeafPalettes, RgbTriplet } from "./leaf-scene-theme";

export const CHROME_SELECTOR = ':root, [data-area="admin"]';

export const CHROME_TOKEN_NAMES = [
  "--color-frame-bg",
  "--color-frame-ink",
  "--color-frame-ink-2",
  "--color-frame-ink-3",
  "--color-frame-ctl",
  "--color-frame-hover",
  "--color-frame-cur-bg",
  "--color-frame-cur-fg",
  "--color-frame-cur-ic",
  "--color-frame-cur-chip",
  "--color-frame-n-bg",
  "--color-frame-div",
  "--color-frame-kbd",
  "--color-frame-av-bg",
  "--color-frame-av-fg",
  "--color-frame-tip",
  "--color-frame-tip-fg",
  "--tino-shadow-frame-cur",
  "--background-image-frame-glow",
  "--color-adm-cur",
  "--color-neon",
  "--background-image-auth-hero",
  "--color-auth-hero-ink",
] as const;

export type ChromeTokenName = (typeof CHROME_TOKEN_NAMES)[number];
export type ChromeTokenMap = Record<ChromeTokenName, string>;

// Matches `--color-ink` in `tino.css`.
const DARK_INK: RgbTriplet = [13, 16, 8];
const DARK_CHROME_MAX_LUM = 0.02;
const HERO_START_MAX_LUM = 0.05;
const HERO_INK_MIN_CONTRAST = 7;

/** Darkens along HSL lightness until relative luminance is at most `maxLum`; keeps `rgb` when already dark enough. */
function darkenToMaxLuminance(rgb: RgbTriplet, maxLum: number): RgbTriplet {
  if (relativeLuminance(rgb) <= maxLum) return rgb;
  const [h, s, l0] = rgbToHsl(rgb);
  let lo = 0;
  let hi = l0;
  let best: RgbTriplet = BLACK;
  for (let i = 0; i < 32; i++) {
    const mid = (lo + hi) / 2;
    const candidate = hslToRgb(h, s, mid);
    if (relativeLuminance(candidate) <= maxLum) {
      best = candidate;
      lo = mid;
    } else {
      hi = mid;
    }
  }
  return best;
}

/** Picks primary ink on `bg`: white when >= 4.5:1, else package dark ink (tightening to black in the narrow mid-luminance band). */
function pickPrimaryInk(bg: RgbTriplet): RgbTriplet {
  if (contrastRatio(WHITE, bg) >= AA_CONTRAST) return WHITE;
  if (contrastRatio(DARK_INK, bg) >= AA_CONTRAST) return DARK_INK;
  return BLACK;
}

/** Mixes `ink` into `bg` up to `desiredWeight`, shrinking the ratio until `ink` stays >= `minContrast` on the surface. */
function fitSurfaceMix(bg: RgbTriplet, ink: RgbTriplet, desiredWeight: number, minContrast = AA_CONTRAST): RgbTriplet {
  const ideal = mixRgb(bg, ink, desiredWeight);
  if (contrastRatio(ink, ideal) >= minContrast) return ideal;
  let lo = 0;
  let hi = desiredWeight;
  let best = bg;
  for (let i = 0; i < 24; i++) {
    const mid = (lo + hi) / 2;
    const candidate = mixRgb(bg, ink, mid);
    if (contrastRatio(ink, candidate) >= minContrast) {
      best = candidate;
      lo = mid;
    } else {
      hi = mid;
    }
  }
  return best;
}

/** Mixes `bg` into `ink` up to `desiredMute`, shrinking the mute ratio until every paired surface meets `minContrast`. */
function fitMutedInk(
  ink: RgbTriplet,
  bg: RgbTriplet,
  desiredMute: number,
  surfaces: readonly RgbTriplet[],
  minContrast = AA_CONTRAST,
): RgbTriplet {
  const passes = (rgb: RgbTriplet) => surfaces.every((surface) => contrastRatio(rgb, surface) >= minContrast);
  const ideal = mixRgb(ink, bg, desiredMute);
  if (passes(ideal)) return ideal;
  let lo = 0;
  let hi = desiredMute;
  let best = ink;
  for (let i = 0; i < 24; i++) {
    const mid = (lo + hi) / 2;
    const candidate = mixRgb(ink, bg, mid);
    if (passes(candidate)) {
      best = candidate;
      lo = mid;
    } else {
      hi = mid;
    }
  }
  return best;
}

/** Computes the three radial-gradient stops (brightest to darkest) for the login AuthHero panel. */
export function authHeroStops(base: RgbTriplet): readonly [RgbTriplet, RgbTriplet, RgbTriplet] {
  const [h, s] = rgbToHsl(base);
  const start =
    relativeLuminance(base) < 0.005 ? hslToRgb(h, s, 0.1) : darkenToMaxLuminance(base, HERO_START_MAX_LUM);
  const startLum = relativeLuminance(start);
  const mid = darkenToMaxLuminance(start, Math.min(0.012, startLum * 0.42));
  const end = darkenToMaxLuminance(mid, Math.min(0.004, relativeLuminance(mid) * 0.4));
  return [start, mid, end];
}

function pickAuthHeroInk(base: RgbTriplet, brightestStop: RgbTriplet): RgbTriplet {
  const tinted = mixRgb(WHITE, base, 0.08);
  return contrastRatio(tinted, brightestStop) >= HERO_INK_MIN_CONTRAST ? tinted : WHITE;
}

/**
 * Pure derivation of all frame and login-hero CSS tokens from a 6-digit hex colour and active theme.
 * Returns null if `hex` is not a valid 6-digit `#rrggbb` colour.
 */
export function chromeTokens(hex: string, theme: Theme): ChromeTokenMap | null {
  const base = parseHexColor(hex);
  if (!base) return null;

  const bgRgb = theme === "dark" ? darkenToMaxLuminance(base, DARK_CHROME_MAX_LUM) : base;
  const inkRgb = pickPrimaryInk(bgRgb);
  const isLightInk = inkRgb === WHITE;

  const hoverRgb = fitSurfaceMix(bgRgb, inkRgb, 0.08);
  const ctlRgb = fitSurfaceMix(bgRgb, inkRgb, 0.11);
  const nBgRgb = fitSurfaceMix(bgRgb, inkRgb, 0.14);
  const kbdRgb = fitSurfaceMix(bgRgb, inkRgb, 0.14);
  const curBgRgb = fitSurfaceMix(bgRgb, inkRgb, 0.16);
  const curChipRgb = fitSurfaceMix(bgRgb, inkRgb, 0.24);
  const divRgb = mixRgb(bgRgb, inkRgb, 0.24);

  const ink2Rgb = fitMutedInk(inkRgb, bgRgb, 0.16, [bgRgb, hoverRgb, ctlRgb, nBgRgb, kbdRgb]);
  const ink3Rgb = fitMutedInk(inkRgb, bgRgb, 0.3, [bgRgb, hoverRgb, ctlRgb]);

  // Accent token for StaffBadge (bg-adm-cur + text-neon), EnvChip status dot (bg-neon on bg-frame-ctl), and admin search focus ring.
  const neonCandidate = isLightInk
    ? lightenToContrast(base, curBgRgb, AA_CONTRAST)
    : darkenToContrast(base, curBgRgb, AA_CONTRAST);
  const neonRgb =
    contrastRatio(neonCandidate, curBgRgb) >= AA_CONTRAST &&
    contrastRatio(neonCandidate, ctlRgb) >= AA_CONTRAST &&
    contrastRatio(neonCandidate, bgRgb) >= AA_CONTRAST
      ? neonCandidate
      : inkRgb;

  const [heroStart, heroMid, heroEnd] = authHeroStops(base);
  const heroInkRgb = pickAuthHeroInk(base, heroStart);

  return {
    "--color-frame-bg": toHex(bgRgb),
    "--color-frame-ink": toHex(inkRgb),
    "--color-frame-ink-2": toHex(ink2Rgb),
    "--color-frame-ink-3": toHex(ink3Rgb),
    "--color-frame-ctl": toHex(ctlRgb),
    "--color-frame-hover": toHex(hoverRgb),
    "--color-frame-cur-bg": toHex(curBgRgb),
    "--color-frame-cur-fg": toHex(inkRgb),
    "--color-frame-cur-ic": toHex(inkRgb),
    "--color-frame-cur-chip": toHex(curChipRgb),
    "--color-frame-n-bg": toHex(nBgRgb),
    "--color-frame-div": toHex(divRgb),
    "--color-frame-kbd": toHex(kbdRgb),
    "--color-frame-av-bg": toHex(inkRgb),
    "--color-frame-av-fg": toHex(bgRgb),
    "--color-frame-tip": toHex(inkRgb),
    "--color-frame-tip-fg": toHex(bgRgb),
    "--tino-shadow-frame-cur": `inset 0 0 0 1px ${toAlphaRgb(inkRgb, 0.35)}`,
    "--background-image-frame-glow": "none",
    "--color-adm-cur": toHex(curBgRgb),
    "--color-neon": toHex(neonRgb),
    "--background-image-auth-hero": `radial-gradient(120% 85% at 65% 25%, ${toHex(heroStart)} 0%, ${toHex(heroMid)} 52%, ${toHex(heroEnd)} 100%)`,
    "--color-auth-hero-ink": toHex(heroInkRgb),
  };
}

/** Derives LeafScene's foliage and lighting colours from a valid `chrome_color`, or null if invalid. */
export function chromeLeafColors(hex: string, dark: boolean): ChromeLeafColors | null {
  const base = parseHexColor(hex);
  if (!base) return null;
  const [h, s, l] = rgbToHsl(base);
  const [heroStart] = authHeroStops(base);
  return {
    brand: hslToRgb(h, s, Math.max(0.36, Math.min(0.52, l + 0.14))),
    brandInk: dark ? hslToRgb(h, Math.min(s, 0.8), 0.56) : hslToRgb(h, s, Math.min(0.32, Math.max(0.22, l))),
    neon: hslToRgb(h, Math.min(s, 0.85), Math.max(0.55, Math.min(0.72, l + 0.28))),
    deep: hslToRgb(h, s, Math.min(0.24, Math.max(0.16, l * 0.75))),
    forest: hslToRgb(h, s, Math.min(0.11, Math.max(0.06, l * 0.35))),
    heroInk: pickAuthHeroInk(base, heroStart),
    codeInk: mixRgb(WHITE, hslToRgb(h, Math.min(s, 0.6), 0.5), 0.22),
    teal: hslToRgb((h + 1 / 12) % 1, Math.min(s, 0.78), dark ? 0.64 : 0.36),
  };
}

/** `chromeLeafColors` for both themes, for LeafScene to take into its lazy chunk; undefined if `hex` is invalid. */
export function chromeLeafPalettes(hex: string | undefined): ChromeLeafPalettes | undefined {
  if (!hex) return undefined;
  const light = chromeLeafColors(hex, false);
  const dark = chromeLeafColors(hex, true);
  return light && dark ? { light, dark } : undefined;
}

const chromeSheets = new WeakMap<Document, CSSStyleSheet>();
const activeChromeColors = new WeakMap<Document, string>();

function buildChromeRule(tokens: ChromeTokenMap): string {
  const declarations = CHROME_TOKEN_NAMES.map((name) => `${name}: ${tokens[name]};`).join(" ");
  return `${CHROME_SELECTOR} { ${declarations} }`;
}

/** Returns the normalized active `chrome_color` applied to `doc`, or undefined when none is active. */
export function getActiveChromeColor(doc: Document | null | undefined = document): string | undefined {
  return doc ? activeChromeColors.get(doc) : undefined;
}

function canAdoptStyleSheets(doc: Document): boolean {
  const sheets = (doc as { adoptedStyleSheets?: unknown }).adoptedStyleSheets;
  return (
    typeof CSSStyleSheet !== "undefined" &&
    typeof CSSStyleSheet.prototype?.replaceSync === "function" &&
    sheets !== undefined &&
    sheets !== null &&
    typeof (sheets as { [Symbol.iterator]?: unknown })[Symbol.iterator] === "function"
  );
}

/** Removes the chrome token sheet from `doc.adoptedStyleSheets`, preserving any other adopted sheets. */
export function clearChromeColor(doc: Document = document): void {
  activeChromeColors.delete(doc);
  const sheet = chromeSheets.get(doc);
  if (!sheet) return;
  if (canAdoptStyleSheets(doc)) {
    doc.adoptedStyleSheets = [...doc.adoptedStyleSheets].filter((item) => item !== sheet);
  }
  chromeSheets.delete(doc);
}

/**
 * Applies derived chrome tokens via an unlayered constructable `CSSStyleSheet` in `doc.adoptedStyleSheets`,
 * or removes the sheet when `color` is absent or invalid.
 */
export function applyChromeColor(
  color: string | undefined,
  theme: Theme,
  doc: Document = document,
): void {
  const base = color ? parseHexColor(color) : null;
  const tokens = color ? chromeTokens(color, theme) : null;
  if (!base || !tokens) {
    clearChromeColor(doc);
    return;
  }
  if (!canAdoptStyleSheets(doc)) {
    activeChromeColors.set(doc, toHex(base));
    return;
  }
  let sheet = chromeSheets.get(doc);
  if (!sheet) {
    sheet = new CSSStyleSheet();
    chromeSheets.set(doc, sheet);
  }
  sheet.replaceSync(buildChromeRule(tokens));
  const current = [...doc.adoptedStyleSheets];
  if (!current.includes(sheet)) {
    doc.adoptedStyleSheets = [...current, sheet];
  }
  activeChromeColors.set(doc, toHex(base));
}

/** Keeps the document's chrome token sheet in sync with the panel's `brand.chrome_color` and active theme. */
export function useChromeColor(color: string | undefined, theme: Theme): void {
  useEffect(() => {
    applyChromeColor(color, theme);
  }, [color, theme]);
}
