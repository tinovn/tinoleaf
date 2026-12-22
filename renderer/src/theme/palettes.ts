// Built-in UI colour palettes for panel appearance (schema/v1 1.18).
// Single table of RGB triplets converted via `toHex` (no hex literals in source, same pattern as `brand-tokens.ts`).
// Every non-leaf palette passes its (brand, chrome) pair directly into the existing `applyBrandColor`,
// `applyChromeColor`, and `applyHeroColor` functions without inventing new tokens or formulas.
// `leaf` clears overrides so the panel matches the original Tino green design system in both customer and staff areas.
import { parseHexColor, toHex } from "../brand/brand-tokens";
import type { RgbTriplet } from "../brand/leaf-scene-theme";
import type { Brand, Palette, PanelInfo } from "../schema";
import type { Theme } from "../shell/use-theme";

export interface PaletteSpec {
  readonly key: Palette;
  /** Brand primary RGB fed into `applyBrandColor`, or undefined to keep `tino.css` Tino green (`leaf`). */
  readonly brand: RgbTriplet | undefined;
  /** Frame RGB fed into `applyChromeColor`, or undefined to keep `tino.css` default frame (`leaf`). */
  readonly chrome: RgbTriplet | undefined;
  /** Swatch dot 1 (primary accent) shown in the Appearance drawer. */
  readonly swatchBrand: RgbTriplet;
  /** Swatch dot 2 (frame chrome) shown in the Appearance drawer. */
  readonly swatchChrome: RgbTriplet;
}

const TINO_GREEN_SWATCH: RgbTriplet = [10, 128, 59];
const TINO_STAFF_CHROME_SWATCH: RgbTriplet = [13, 16, 8];
const TINO_LIGHT_FRAME_SWATCH: RgbTriplet = [243, 245, 248];
const TINO_DARK_FRAME_SWATCH: RgbTriplet = [17, 24, 21];

export const PALETTES: readonly PaletteSpec[] = [
  {
    key: "leaf",
    brand: undefined,
    chrome: undefined,
    swatchBrand: TINO_GREEN_SWATCH,
    swatchChrome: TINO_STAFF_CHROME_SWATCH,
  },
  {
    key: "ocean",
    brand: [29, 111, 242],
    chrome: [15, 42, 110],
    swatchBrand: [29, 111, 242],
    swatchChrome: [15, 42, 110],
  },
  {
    key: "indigo",
    brand: [79, 70, 229],
    chrome: [30, 27, 75],
    swatchBrand: [79, 70, 229],
    swatchChrome: [30, 27, 75],
  },
  {
    key: "violet",
    brand: [124, 58, 237],
    chrome: [46, 16, 101],
    swatchBrand: [124, 58, 237],
    swatchChrome: [46, 16, 101],
  },
  {
    key: "lotus",
    brand: [219, 39, 119],
    chrome: [80, 7, 36],
    swatchBrand: [219, 39, 119],
    swatchChrome: [80, 7, 36],
  },
  {
    key: "amber",
    brand: [217, 95, 14],
    chrome: [67, 20, 7],
    swatchBrand: [217, 95, 14],
    swatchChrome: [67, 20, 7],
  },
  {
    key: "teal",
    brand: [15, 118, 110],
    chrome: [19, 78, 74],
    swatchBrand: [15, 118, 110],
    swatchChrome: [19, 78, 74],
  },
  {
    key: "slate",
    brand: [51, 65, 85],
    chrome: [15, 23, 42],
    swatchBrand: [51, 65, 85],
    swatchChrome: [15, 23, 42],
  },
] as const;

const PALETTE_MAP = new Map<string, PaletteSpec>(PALETTES.map((p) => [p.key, p]));

export function isKnownPalette(value: unknown): value is Palette {
  return typeof value === "string" && PALETTE_MAP.has(value);
}

export function getPaletteSpec(key: Palette): PaletteSpec {
  return PALETTE_MAP.get(key) ?? PALETTES[0]!;
}

export interface ResolvedColors {
  readonly brand: string | undefined;
  readonly chrome: string | undefined;
}

/** Resolves the (brand, chrome) hex pair to pass to `applyBrandColor`, `applyChromeColor`, and `applyHeroColor`. */
export function resolvePaletteColors(palette: Palette | undefined, brand: Brand): ResolvedColors {
  if (palette && PALETTE_MAP.has(palette)) {
    const spec = PALETTE_MAP.get(palette)!;
    return {
      brand: spec.brand ? toHex(spec.brand) : undefined,
      chrome: spec.chrome ? toHex(spec.chrome) : undefined,
    };
  }
  return {
    brand: brand.color,
    chrome: brand.chrome_color,
  };
}

/** Swatch pair shown for the "Default" option, reflecting the panel's declared palette or brand/chrome colors. */
export function defaultSwatchPair(panel: PanelInfo, theme: Theme): readonly [RgbTriplet, RgbTriplet] {
  const declaredPalette = isKnownPalette(panel.appearance?.palette) ? panel.appearance.palette : undefined;
  if (declaredPalette) {
    const spec = getPaletteSpec(declaredPalette);
    return [spec.swatchBrand, spec.swatchChrome];
  }
  const brandRgb = (panel.brand.color ? parseHexColor(panel.brand.color) : null) ?? TINO_GREEN_SWATCH;
  const fallbackChrome =
    panel.area === "staff"
      ? TINO_STAFF_CHROME_SWATCH
      : theme === "dark"
        ? TINO_DARK_FRAME_SWATCH
        : TINO_LIGHT_FRAME_SWATCH;
  const chromeRgb = (panel.brand.chrome_color ? parseHexColor(panel.brand.chrome_color) : null) ?? fallbackChrome;
  return [brandRgb, chromeRgb];
}

// Constructable CSSStyleSheet for swatch dot CSS variables (CSP-safe, zero inline `style=` in JSX).
const swatchSheets = new WeakMap<Document, CSSStyleSheet>();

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

/** Writes `--swatch-brand` and `--swatch-chrome` rules for every palette swatch card into an adopted stylesheet. */
export function syncPaletteSwatchSheet(panel: PanelInfo, theme: Theme, doc: Document = document): void {
  if (!canAdoptStyleSheets(doc)) return;
  const [defBrand, defChrome] = defaultSwatchPair(panel, theme);
  const rules = [
    `[data-palette-swatch="default"] { --swatch-brand: ${toHex(defBrand)}; --swatch-chrome: ${toHex(defChrome)}; }`,
    ...PALETTES.map(
      (p) =>
        `[data-palette-swatch="${p.key}"] { --swatch-brand: ${toHex(p.swatchBrand)}; --swatch-chrome: ${toHex(p.swatchChrome)}; }`,
    ),
  ];
  let sheet = swatchSheets.get(doc);
  if (!sheet) {
    sheet = new CSSStyleSheet();
    swatchSheets.set(doc, sheet);
  }
  sheet.replaceSync(rules.join(" "));
  const current = [...doc.adoptedStyleSheets];
  if (!current.includes(sheet)) {
    doc.adoptedStyleSheets = [...current, sheet];
  }
}

/** Removes the palette swatch stylesheet from `doc.adoptedStyleSheets`. */
export function clearPaletteSwatchSheet(doc: Document = document): void {
  const sheet = swatchSheets.get(doc);
  if (!sheet) return;
  if (canAdoptStyleSheets(doc)) {
    doc.adoptedStyleSheets = [...doc.adoptedStyleSheets].filter((item) => item !== sheet);
  }
  swatchSheets.delete(doc);
}
