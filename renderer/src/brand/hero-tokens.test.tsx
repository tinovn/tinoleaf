// Unit, integration, and axe accessibility tests for per-panel `area_hero` colour tokens: WCAG 2.1 AA contrast
// (>= 4.5:1 text/accent, >= 3:1 chart stroke) across light and dark themes for 10 reference colours, CSSOM
// application (chrome_color over brand_color fallback, theme toggle rewrite, cleanup, no <style> tags), and
// axe WCAG 2.2 AA verification for a themed `area_hero` widget in light and dark modes.
import { createRequire } from "node:module";
import { resolve } from "node:path";
import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it } from "vitest";
import type { Boot, ChartWidget as ChartNode, ChartWidgetData, Page } from "../schema";
import { boot, fixture, json, renderPanel } from "../test-utils/render-panel";
import {
  WHITE,
  clearBrandColor,
  contrastRatio,
  mixRgb,
  parseHexColor,
  relativeLuminance,
} from "./brand-tokens";
import { clearChromeColor } from "./chrome-tokens";
import {
  HERO_TOKEN_NAMES,
  applyHeroColor,
  clearHeroColor,
  heroTokens,
} from "./hero-tokens";
import type { RgbTriplet } from "./leaf-scene-theme";

const HASH = String.fromCharCode(35);
const hex = (digits: string) => `${HASH}${digits}`;

const SAMPLE_COLORS = [
  { label: "Dark Doan blue", digits: "0f2a6e" },
  { label: "Doan blue", digits: "1a40a0" },
  { label: "Teal 700", digits: "0f766e" },
  { label: "Warehouse teal", digits: "134e4a" },
  { label: "Pale indigo", digits: "e0e7ff" },
  { label: "Mid grey", digits: "808080" },
  { label: "Deep red", digits: "b42318" },
  { label: "Bright yellow", digits: "facc15" },
  { label: "Pure white", digits: "ffffff" },
  { label: "Pure black", digits: "000000" },
] as const;

interface AxeViolation {
  id: string;
  impact?: string | null;
  help: string;
  nodes: Array<{ target: string[] }>;
}

interface AxeRunner {
  run(
    context: Document | Element,
    options?: { runOnly?: { type: "tag"; values: string[] }; rules?: Record<string, { enabled: boolean }> },
  ): Promise<{ violations: AxeViolation[] }>;
}

const req = createRequire(resolve(process.cwd(), "package.json"));
const axe = createRequire(req.resolve("@axe-core/playwright"))("axe-core") as AxeRunner;
const WCAG_TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];

async function expectNoAxeViolations(root: Element, name: string) {
  const results = await axe.run(root, {
    runOnly: { type: "tag", values: WCAG_TAGS },
    // jsdom does not render canvas/gradient pixels for computed contrast; exact ratios are asserted in heroTokens tests.
    rules: { "color-contrast": { enabled: false } },
  });
  const summary = results.violations.map(
    (v) => `${v.id} (${v.impact ?? "unknown"}): ${v.help} [${v.nodes.map((n) => n.target.join(" ")).join(" | ")}]`,
  );
  expect(summary, `${name}:\n${summary.join("\n")}`).toEqual([]);
}

function parseHeroBackground(value: string): {
  glowRgb: RgbTriplet;
  glowAlpha: number;
  bgHex: string;
  bgRgb: RgbTriplet;
} | null {
  const re = new RegExp(
    `^radial-gradient\\(110% 150% at 100% 0%, rgb\\((\\d+) (\\d+) (\\d+) / (0\\.\\d+)\\), transparent 56%\\), linear-gradient\\((${HASH}[0-9a-f]{6}), (${HASH}[0-9a-f]{6})\\)$`,
  );
  const match = re.exec(value);
  if (!match || match[5] !== match[6]) return null;
  const bgRgb = parseHexColor(match[5]!);
  if (!bgRgb) return null;
  return {
    glowRgb: [Number(match[1]), Number(match[2]), Number(match[3])],
    glowAlpha: Number(match[4]),
    bgHex: match[5]!,
    bgRgb,
  };
}

afterEach(() => {
  window.localStorage.clear();
  delete document.documentElement.dataset.theme;
  document.documentElement.lang = "";
  clearBrandColor();
  clearChromeColor();
  clearHeroColor();
});

describe("heroTokens", () => {
  it.each(SAMPLE_COLORS)(
    "meets WCAG contrast, luminance, and token invariants in light and dark themes for $label",
    ({ digits }) => {
      const input = hex(digits);

      for (const theme of ["light", "dark"] as const) {
        const tokens = heroTokens(input, theme);
        expect(tokens).not.toBeNull();
        if (!tokens) continue;

        expect(Object.keys(tokens).sort()).toEqual([...HERO_TOKEN_NAMES].sort());

        // Background keeps the exact radial-gradient + linear-gradient layout and near-black luminance in [0.01, 0.02].
        const parsedBg = parseHeroBackground(tokens["--background-image-hero"]);
        expect(parsedBg).not.toBeNull();
        if (!parsedBg) continue;
        const { glowRgb, glowAlpha, bgHex, bgRgb } = parsedBg;

        expect(glowAlpha).toBe(theme === "dark" ? 0.2 : 0.26);
        const bgLum = relativeLuminance(bgRgb);
        expect(bgLum).toBeGreaterThanOrEqual(0.01);
        expect(bgLum).toBeLessThanOrEqual(0.02);

        const glowPeak = mixRgb(bgRgb, glowRgb, glowAlpha);

        // Primary and secondary text meet >= 4.5:1 on both the flat base and the brightest point of the glow.
        const ink = parseHexColor(tokens["--color-hero-ink"])!;
        const ink2 = parseHexColor(tokens["--color-hero-ink-2"])!;
        expect(tokens["--color-hero-ink"]).toBe(hex("ffffff"));
        expect(contrastRatio(ink, bgRgb)).toBeGreaterThanOrEqual(4.5);
        expect(contrastRatio(ink, glowPeak)).toBeGreaterThanOrEqual(4.5);
        expect(contrastRatio(ink2, bgRgb)).toBeGreaterThanOrEqual(4.5);
        expect(contrastRatio(ink2, glowPeak)).toBeGreaterThanOrEqual(4.5);

        // Stroke reaches >= 3:1 on base and glow peak; dot-ring matches stroke at 0.28 alpha.
        const stroke = parseHexColor(tokens["--color-hero-stroke"])!;
        expect(contrastRatio(stroke, bgRgb)).toBeGreaterThanOrEqual(3);
        expect(contrastRatio(stroke, glowPeak)).toBeGreaterThanOrEqual(3);
        expect(tokens["--color-hero-dot-ring"]).toBe(`rgb(${stroke[0]} ${stroke[1]} ${stroke[2]} / 0.28)`);

        // Grid line and chip surface preserve translucent white overlays.
        expect(tokens["--color-hero-line"]).toBe("rgb(255 255 255 / 0.1)");
        expect(tokens["--color-hero-chip"]).toBe("rgb(255 255 255 / 0.1)");

        // Accent reaches >= 4.5:1 on the translucent chip blended over both the flat base and glow peak.
        const accent = parseHexColor(tokens["--color-hero-accent"])!;
        const chipOnBg = mixRgb(bgRgb, WHITE, 0.1);
        const chipOnGlow = mixRgb(glowPeak, WHITE, 0.1);
        expect(contrastRatio(accent, chipOnBg)).toBeGreaterThanOrEqual(4.5);
        expect(contrastRatio(accent, chipOnGlow)).toBeGreaterThanOrEqual(4.5);
        expect(contrastRatio(accent, bgRgb)).toBeGreaterThanOrEqual(4.5);
        expect(contrastRatio(accent, glowPeak)).toBeGreaterThanOrEqual(4.5);

        // Tooltip uses white background, flat base as primary ink, and >= 4.5:1 muted secondary ink on white.
        const tip = parseHexColor(tokens["--color-hero-tip"])!;
        const tipFg = parseHexColor(tokens["--color-hero-tip-fg"])!;
        const tipFg2 = parseHexColor(tokens["--color-hero-tip-fg-2"])!;
        expect(tokens["--color-hero-tip"]).toBe(hex("ffffff"));
        expect(tokens["--color-hero-tip-fg"]).toBe(bgHex);
        expect(contrastRatio(tipFg, tip)).toBeGreaterThanOrEqual(4.5);
        expect(contrastRatio(tipFg2, tip)).toBeGreaterThanOrEqual(4.5);

        // Ring is transparent in light mode and a 1px ring slightly lighter than the flat base in dark mode.
        if (theme === "light") {
          expect(tokens["--tino-shadow-hero-ring"]).toBe("0 0 0 0 transparent");
        } else {
          const ringMatch = new RegExp(`^0 0 0 1px (${HASH}[0-9a-f]{6})$`).exec(tokens["--tino-shadow-hero-ring"]);
          expect(ringMatch).not.toBeNull();
          const ringRgb = parseHexColor(ringMatch![1]!)!;
          expect(relativeLuminance(ringRgb)).toBeGreaterThan(bgLum);
        }
      }
    },
  );

  it("normalizes uppercase hex digits and returns null for invalid inputs", () => {
    expect(heroTokens(hex("0F2A6E"), "light")).toEqual(heroTokens(hex("0f2a6e"), "light"));
    expect(heroTokens("", "light")).toBeNull();
    expect(heroTokens("0f2a6e", "light")).toBeNull();
    expect(heroTokens(hex("123"), "light")).toBeNull();
    expect(heroTokens(hex("zzzzzz"), "light")).toBeNull();
    expect(heroTokens(` ${hex("0f2a6e")} `, "light")).toBeNull();
  });
});

describe("applyHeroColor and App root hook", () => {
  it("leaves hero tokens untouched when neither brand_color nor chrome_color is set", () => {
    const styleCountBefore = document.head.querySelectorAll("style").length;
    const view = renderPanel("/admin/login");
    expect(document.head.querySelectorAll("style").length).toBe(styleCountBefore);
    for (const name of HERO_TOKEN_NAMES) {
      expect(document.documentElement.style.getPropertyValue(name)).toBe("");
    }
    view.unmount();
  });

  it("follows brand_color when chrome_color is absent", () => {
    const brand = hex("1a40a0");
    const brandedBoot: Boot = {
      ...boot,
      panel: {
        ...boot.panel,
        brand: { ...boot.panel.brand, color: brand },
      },
    };
    const expected = heroTokens(brand, "light")!;
    const view = renderPanel("/admin/login", [], brandedBoot);
    for (const name of HERO_TOKEN_NAMES) {
      expect(document.documentElement.style.getPropertyValue(name)).toBe(expected[name]);
    }
    view.unmount();
  });

  it("prefers chrome_color over brand_color, rewrites on theme toggle, and clears cleanly when removed", async () => {
    const user = userEvent.setup();
    const brand = hex("0f766e");
    const chrome = hex("0f2a6e");
    const dualBoot: Boot = {
      ...boot,
      panel: {
        ...boot.panel,
        brand: { ...boot.panel.brand, color: brand, chrome_color: chrome },
      },
    };

    const styleCountBefore = document.head.querySelectorAll("style").length;
    const view = renderPanel("/admin/login", [], dualBoot);
    expect(document.head.querySelectorAll("style").length).toBe(styleCountBefore);

    const expectedLight = heroTokens(chrome, "light")!;
    const brandLight = heroTokens(brand, "light")!;
    expect(expectedLight["--color-hero-stroke"]).not.toBe(brandLight["--color-hero-stroke"]);
    for (const name of HERO_TOKEN_NAMES) {
      expect(document.documentElement.style.getPropertyValue(name)).toBe(expectedLight[name]);
    }

    // Toggling to dark theme rewrites hero tokens in place (ring + glow opacity + surface elevation).
    await user.click(screen.getByRole("button", { name: "Đổi giao diện sáng / tối" }));
    const expectedDark = heroTokens(chrome, "dark")!;
    for (const name of HERO_TOKEN_NAMES) {
      expect(document.documentElement.style.getPropertyValue(name)).toBe(expectedDark[name]);
    }
    expect(document.documentElement.style.getPropertyValue("--tino-shadow-hero-ring")).not.toBe(
      expectedLight["--tino-shadow-hero-ring"],
    );
    view.unmount();

    // Removing both colours clears every hero token from root.
    applyHeroColor(undefined, undefined, "dark");
    for (const name of HERO_TOKEN_NAMES) {
      expect(document.documentElement.style.getPropertyValue(name)).toBe("");
    }
  });

  it("falls back to valid brand_color when chrome_color is invalid and clears when both are invalid", () => {
    const brand = hex("b42318");
    const expected = heroTokens(brand, "light")!;
    applyHeroColor(brand, "not-a-hex", "light");
    for (const name of HERO_TOKEN_NAMES) {
      expect(document.documentElement.style.getPropertyValue(name)).toBe(expected[name]);
    }

    applyHeroColor("bad", "also-bad", "light");
    for (const name of HERO_TOKEN_NAMES) {
      expect(document.documentElement.style.getPropertyValue(name)).toBe("");
    }
  });
});

describe("area_hero axe accessibility with panel colour", () => {
  it("passes axe in both light and dark themes when area_hero uses panel colours", async () => {
    const user = userEvent.setup();
    const chrome = hex("0f2a6e");
    const brand = hex("1a40a0");
    const themedBoot: Boot = {
      ...boot,
      panel: {
        ...boot.panel,
        brand: { ...boot.panel.brand, color: brand, chrome_color: chrome },
      },
    };
    const heroWidget: ChartNode = {
      type: "chart",
      id: "doanh-thu-hero",
      title: "Doanh thu theo ngày",
      subtitle: "Đơn đã thanh toán",
      variant: "area_hero",
      format: "money",
      currency: "VND",
      ranges: [
        { key: "7d", label: "7 ngày" },
        { key: "14d", label: "14 ngày" },
      ],
      default_range: "14d",
    };
    const baseDash = fixture("page.shop-dashboard") as Page;
    const heroDash: Page = {
      ...baseDash,
      panel: themedBoot.panel,
      widgets: [heroWidget],
    };
    const revenueData = fixture("widget-data.chart-revenue") as ChartWidgetData;

    const view = renderPanel(
      "/admin",
      [
        (r) => {
          if (r.url.pathname === "/admin/_schema") return json(heroDash);
          if (r.url.pathname === "/admin/_widgets/doanh-thu-hero") return json(revenueData);
          return undefined;
        },
      ],
      themedBoot,
    );

    expect(await screen.findByText("140.570.000 đ")).toBeTruthy();
    expect(view.container.querySelector(".bg-hero")).toBeTruthy();
    expect(document.documentElement.style.getPropertyValue("--background-image-hero")).toBe(
      heroTokens(chrome, "light")!["--background-image-hero"],
    );
    await expectNoAxeViolations(view.container, "area_hero themed (light)");

    await user.click(screen.getByRole("button", { name: "Chuyển sang giao diện tối" }));
    expect(document.documentElement.dataset.theme).toBe("dark");
    expect(document.documentElement.style.getPropertyValue("--background-image-hero")).toBe(
      heroTokens(chrome, "dark")!["--background-image-hero"],
    );
    await expectNoAxeViolations(view.container, "area_hero themed (dark)");
  }, 15_000);
});
