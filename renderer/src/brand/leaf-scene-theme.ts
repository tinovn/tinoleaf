// Theme colour resolution for LeafScene: reads live tino-ui CSS custom properties from the document root
// and falls back to a single RGB table when tokens are absent (e.g. headless unit tests). When `chrome_color`
// is active, the caller passes the foliage palette (`neon`, `deep`, `forest`, and lighting tones) derived from the
// chrome hue for both themes. This file has no runtime import: it is part of the lazy leaf-scene chunk, and a
// chunk that imports the entry bundle makes the browser run the entry a second time (the page loads it with a
// cache-busting query the chunk's import lacks), mounting the app twice. No hex literals.

export type RgbTriplet = readonly [number, number, number];

/** Foliage and lighting colours derived from `chrome_color` for one theme (see `chromeLeafPalettes`). */
export interface ChromeLeafColors {
  brand: RgbTriplet;
  brandInk: RgbTriplet;
  neon: RgbTriplet;
  deep: RgbTriplet;
  forest: RgbTriplet;
  heroInk: RgbTriplet;
  codeInk: RgbTriplet;
  teal: RgbTriplet;
}

/** `ChromeLeafColors` for the light and the dark theme, so a theme toggle needs no recomputation. */
export interface ChromeLeafPalettes {
  light: ChromeLeafColors;
  dark: ChromeLeafColors;
}

export interface LeafScenePalette {
  dark: boolean;
  brand: RgbTriplet;
  brandInk: RgbTriplet;
  neon: RgbTriplet;
  deep: RgbTriplet;
  forest: RgbTriplet;
  heroInk: RgbTriplet;
  codeInk: RgbTriplet;
  teal: RgbTriplet;
  panel: RgbTriplet;
  line: RgbTriplet;
}

const FALLBACK_LIGHT: Omit<LeafScenePalette, "dark"> = {
  brand: [15, 194, 89],
  brandInk: [10, 128, 59],
  neon: [52, 226, 124],
  deep: [8, 99, 46],
  forest: [5, 46, 22],
  heroInk: [231, 238, 234],
  codeInk: [207, 233, 217],
  teal: [13, 143, 132],
  panel: [255, 255, 255],
  line: [211, 217, 225],
};

const FALLBACK_DARK: Omit<LeafScenePalette, "dark"> = {
  ...FALLBACK_LIGHT,
  brandInk: [61, 220, 132],
  teal: [94, 234, 212],
  panel: [17, 24, 21],
  line: [51, 64, 58],
};

const HASH_CODE = 35;

function clampByte(n: number): number {
  if (!Number.isFinite(n)) return 0;
  return Math.max(0, Math.min(255, Math.round(n)));
}

/** Parses common CSS colour strings (hash hex, comma or space rgb/rgba) into an RGB byte triplet. */
export function parseCssRgb(raw: string): RgbTriplet | null {
  const value = raw.trim();
  if (!value) return null;

  if (value.charCodeAt(0) === HASH_CODE) {
    const body = value.slice(1);
    if (/^[0-9a-f]{3}$/i.test(body)) {
      const r = parseInt(body[0]! + body[0]!, 16);
      const g = parseInt(body[1]! + body[1]!, 16);
      const b = parseInt(body[2]! + body[2]!, 16);
      return [r, g, b];
    }
    if (/^[0-9a-f]{6}([0-9a-f]{2})?$/i.test(body)) {
      const r = parseInt(body.slice(0, 2), 16);
      const g = parseInt(body.slice(2, 4), 16);
      const b = parseInt(body.slice(4, 6), 16);
      return [r, g, b];
    }
    return null;
  }

  const rgbMatch = /^rgba?\(\s*([0-9.]+%?)\s*[,\s]\s*([0-9.]+%?)\s*[,\s]\s*([0-9.]+%?)(?:\s*[,/]\s*[0-9.%]+)?\s*\)$/i.exec(
    value,
  );
  if (rgbMatch) {
    const channel = (token: string) =>
      token.endsWith("%") ? clampByte((parseFloat(token) / 100) * 255) : clampByte(parseFloat(token));
    return [channel(rgbMatch[1]!), channel(rgbMatch[2]!), channel(rgbMatch[3]!)];
  }

  return null;
}

/** Formats an RGB triplet as a CSS rgb() string for Three.js Color.setStyle. */
export function toRgbString(rgb: RgbTriplet): string {
  return `rgb(${rgb[0]}, ${rgb[1]}, ${rgb[2]})`;
}

/** Reads the active tino-ui colour tokens from `root` (defaults to document.documentElement). */
export function resolveLeafScenePalette(
  root: Element = document.documentElement,
  chromeLeaf?: ChromeLeafPalettes,
): LeafScenePalette {
  const dark = root.getAttribute("data-theme") === "dark";
  const fallback = dark ? FALLBACK_DARK : FALLBACK_LIGHT;
  const styles = typeof window !== "undefined" && window.getComputedStyle ? window.getComputedStyle(root) : null;

  const read = (token: string, backup: RgbTriplet): RgbTriplet => {
    if (!styles) return backup;
    return parseCssRgb(styles.getPropertyValue(token)) ?? backup;
  };

  const chromePalette = chromeLeaf ? chromeLeaf[dark ? "dark" : "light"] : null;
  if (chromePalette) {
    return {
      dark,
      brand: chromePalette.brand,
      brandInk: chromePalette.brandInk,
      neon: chromePalette.neon,
      deep: chromePalette.deep,
      forest: chromePalette.forest,
      heroInk: read("--color-auth-hero-ink", chromePalette.heroInk),
      codeInk: chromePalette.codeInk,
      teal: chromePalette.teal,
      panel: read("--color-panel", fallback.panel),
      line: read("--color-line-2", fallback.line),
    };
  }

  return {
    dark,
    brand: read("--color-brand", fallback.brand),
    brandInk: read("--color-brand-ink", fallback.brandInk),
    neon: read("--color-neon", fallback.neon),
    deep: read("--color-deep", fallback.deep),
    forest: read("--color-forest", fallback.forest),
    heroInk: read("--color-auth-hero-ink", fallback.heroInk),
    codeInk: read("--color-code-ink", fallback.codeInk),
    teal: read("--color-hue-teal", fallback.teal),
    panel: read("--color-panel", fallback.panel),
    line: read("--color-line-2", fallback.line),
  };
}
