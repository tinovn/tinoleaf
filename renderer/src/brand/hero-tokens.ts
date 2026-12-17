// Per-panel `area_hero` chart colour tokens derived from `panel.brand.chrome_color` (falling back to
// `panel.brand.color`) at WCAG 2.1 AA contrast (>= 4.5:1 for text/accent, >= 3:1 for chart stroke) in both
// light and dark themes. Applied via CSSOM (`document.documentElement.style.setProperty`) so CSP stays intact
// and `tino.css` defaults remain untouched when neither colour is configured. No hex literals in source.
import { useEffect } from "react";
import type { Theme } from "../shell/use-theme";
import {
  AA_CONTRAST,
  BLACK,
  WHITE,
  darkenToContrast,
  hslToRgb,
  lightenToContrast,
  mixRgb,
  parseHexColor,
  rgbToHsl,
  toAlphaRgb,
  toHex,
} from "./brand-tokens";

export const HERO_TOKEN_NAMES = [
  "--color-hero-ink",
  "--color-hero-ink-2",
  "--color-hero-line",
  "--color-hero-chip",
  "--color-hero-stroke",
  "--color-hero-accent",
  "--color-hero-dot-ring",
  "--color-hero-tip",
  "--color-hero-tip-fg",
  "--color-hero-tip-fg-2",
  "--tino-shadow-hero-ring",
  "--background-image-hero",
] as const;

export type HeroTokenName = (typeof HERO_TOKEN_NAMES)[number];
export type HeroTokenMap = Record<HeroTokenName, string>;

const LIGHT_BG_MAX_LUM = 0.0115;
const DARK_BG_MAX_LUM = 0.0155;
const BG_MAX_SAT = 0.45;

const LIGHT_GLOW_ALPHA = 0.26;
const DARK_GLOW_ALPHA = 0.2;
const GLOW_MAX_SAT = 0.85;
const GLOW_MIN_LUM = 0.18;
const GLOW_MAX_LUM = 0.36;

const INK2_MAX_SAT = 0.2;
const STROKE_MAX_SAT = 0.86;
// The default neon line sits at ~11:1 on its ink surface: keep derived lines as bright, not just above 3:1.
const STROKE_BG_TARGET = 8.5;
const STROKE_GLOW_TARGET = 6;
const ACCENT_CONTRAST_TARGET = 4.55;
const DOT_RING_ALPHA = 0.28;
const WHITE_OVERLAY_ALPHA = 0.1;
const TIP_FG2_MAX_SAT = 0.16;
const DARK_RING_MIX = 0.09;

/** WCAG contrast against white equivalent to relative luminance <= `maxLum`. */
function contrastForMaxLuminance(maxLum: number): number {
  return 1.05 / (maxLum + 0.05);
}

/** WCAG contrast against black equivalent to relative luminance >= `minLum`. */
function contrastForMinLuminance(minLum: number): number {
  return (minLum + 0.05) / 0.05;
}

/**
 * Pure derivation of the `area_hero` CSS tokens from a 6-digit hex colour and active theme.
 * Returns null if `hex` is not a valid 6-digit `#rrggbb` colour.
 */
export function heroTokens(hex: string, theme: Theme): HeroTokenMap | null {
  const base = parseHexColor(hex);
  if (!base) return null;

  const [h, s, l] = rgbToHsl(base);

  // Near-black flat surface tinted by the panel hue (relative luminance ~0.011 light, ~0.015 dark).
  const bgTargetLum = theme === "dark" ? DARK_BG_MAX_LUM : LIGHT_BG_MAX_LUM;
  const bgSeed = hslToRgb(h, Math.min(s, BG_MAX_SAT), 0.5);
  const bgRgb = darkenToContrast(bgSeed, WHITE, contrastForMaxLuminance(bgTargetLum));

  // Top-right corner radial glow: luminous shade of the panel hue with the same alpha as `tino.css`.
  const glowSat = Math.min(s, GLOW_MAX_SAT);
  const glowSeed = hslToRgb(h, glowSat, Math.min(0.6, Math.max(0.52, l)));
  const glowRgb = darkenToContrast(
    lightenToContrast(glowSeed, BLACK, contrastForMinLuminance(GLOW_MIN_LUM)),
    WHITE,
    contrastForMaxLuminance(GLOW_MAX_LUM),
  );
  const glowAlpha = theme === "dark" ? DARK_GLOW_ALPHA : LIGHT_GLOW_ALPHA;
  const glowPeak = mixRgb(bgRgb, glowRgb, glowAlpha);

  // Secondary text: subtle hue-tinted light neutral meeting >= 4.5:1 on both the flat base and glow peak.
  const ink2Seed = hslToRgb(h, Math.min(s, INK2_MAX_SAT), 0.72);
  const ink2Rgb = lightenToContrast(lightenToContrast(ink2Seed, bgRgb, AA_CONTRAST), glowPeak, AA_CONTRAST);

  // Chart line and dot: vivid bright shade of the panel hue (smooth lightness floor for low-saturation inputs).
  const strokeSat = Math.min(s, STROKE_MAX_SAT);
  const strokeLightness = 0.7 - 0.1 * Math.min(1, strokeSat / 0.3);
  const strokeSeed = hslToRgb(h, strokeSat, strokeLightness);
  const strokeRgb = lightenToContrast(
    lightenToContrast(strokeSeed, bgRgb, STROKE_BG_TARGET),
    glowPeak,
    STROKE_GLOW_TARGET,
  );

  // Icon, focus outline, and delta chip text: >= 4.5:1 on the translucent chip over both base and glow peak.
  const chipOnBg = mixRgb(bgRgb, WHITE, WHITE_OVERLAY_ALPHA);
  const chipOnGlow = mixRgb(glowPeak, WHITE, WHITE_OVERLAY_ALPHA);
  const accentRgb = lightenToContrast(
    lightenToContrast(
      lightenToContrast(lightenToContrast(strokeRgb, bgRgb, AA_CONTRAST), glowPeak, AA_CONTRAST),
      chipOnBg,
      ACCENT_CONTRAST_TARGET,
    ),
    chipOnGlow,
    ACCENT_CONTRAST_TARGET,
  );

  // Tooltip secondary text on white, softly tinted by the panel hue.
  const tipFg2Seed = hslToRgb(h, Math.min(s, TIP_FG2_MAX_SAT), 0.4);
  const tipFg2Rgb = darkenToContrast(tipFg2Seed, WHITE, AA_CONTRAST);

  // Dark mode draws a subtle 1px hairline ring slightly lighter than the flat surface; light matches `tino.css`.
  const ringRgb = mixRgb(bgRgb, WHITE, DARK_RING_MIX);
  const heroRing = theme === "dark" ? `0 0 0 1px ${toHex(ringRgb)}` : "0 0 0 0 transparent";

  const bgHex = toHex(bgRgb);
  const whiteOverlay = toAlphaRgb(WHITE, WHITE_OVERLAY_ALPHA);

  return {
    "--color-hero-ink": toHex(WHITE),
    "--color-hero-ink-2": toHex(ink2Rgb),
    "--color-hero-line": whiteOverlay,
    "--color-hero-chip": whiteOverlay,
    "--color-hero-stroke": toHex(strokeRgb),
    "--color-hero-accent": toHex(accentRgb),
    "--color-hero-dot-ring": toAlphaRgb(strokeRgb, DOT_RING_ALPHA),
    "--color-hero-tip": toHex(WHITE),
    "--color-hero-tip-fg": bgHex,
    "--color-hero-tip-fg-2": toHex(tipFg2Rgb),
    "--tino-shadow-hero-ring": heroRing,
    "--background-image-hero": `radial-gradient(110% 150% at 100% 0%, ${toAlphaRgb(glowRgb, glowAlpha)}, transparent 56%), linear-gradient(${bgHex}, ${bgHex})`,
  };
}

/** Removes any custom hero tokens previously written to `root`, restoring `tino.css` defaults. */
export function clearHeroColor(root: HTMLElement = document.documentElement): void {
  for (const name of HERO_TOKEN_NAMES) {
    if (root.style.getPropertyValue(name)) {
      root.style.removeProperty(name);
    }
  }
}

/**
 * Applies derived `area_hero` tokens to `root` via CSSOM from `chrome` when valid, else `brand`,
 * or removes all overrides when neither colour is valid.
 */
export function applyHeroColor(
  brand: string | undefined,
  chrome: string | undefined,
  theme: Theme,
  root: HTMLElement = document.documentElement,
): void {
  const tokens = (chrome ? heroTokens(chrome, theme) : null) ?? (brand ? heroTokens(brand, theme) : null);
  if (!tokens) {
    clearHeroColor(root);
    return;
  }
  for (const name of HERO_TOKEN_NAMES) {
    root.style.setProperty(name, tokens[name]);
  }
}

/** Keeps the root element's `area_hero` tokens in sync with the panel's colours and active theme. */
export function useHeroColor(brand: string | undefined, chrome: string | undefined, theme: Theme): void {
  useEffect(() => {
    applyHeroColor(brand, chrome, theme);
  }, [brand, chrome, theme]);
}
