// Captures screenshots of site/out served with production CSP headers:
//  - /vi/docs/rust/0.x/resources (1440 dark, 1440 light, 390 dark);
//  - /vi/docs/rust/0.x/resources/creating-resources (1440 dark, 1440 light, 390 dark);
//  - /vi/docs/go/0.x/resources/creating-resources (1440 dark, 1440 light, 390 dark);
//  - open search dialog on /vi/docs/rust/0.x/resources (1440 dark, 1440 light, 390 dark).
import { mkdirSync } from "node:fs";
import { join, resolve } from "node:path";
import { chromium } from "@playwright/test";
import { createSiteServer } from "./serve-out.mjs";

const PORT = Number(process.env.E2E_PORT ?? 3650);
const SHOTS_DIR = resolve(process.env.SHOTS_DIR ?? "shots");

const SHOTS = [
  { name: "resources-rust-dark-1440.png", path: "/vi/docs/rust/0.x/resources", width: 1440, height: 900, dark: true, fullPage: true },
  { name: "resources-rust-light-1440.png", path: "/vi/docs/rust/0.x/resources", width: 1440, height: 900, dark: false, fullPage: true },
  { name: "resources-rust-dark-390.png", path: "/vi/docs/rust/0.x/resources", width: 390, height: 844, dark: true, fullPage: true },
  {
    name: "creating-resources-rust-dark-1440.png",
    path: "/vi/docs/rust/0.x/resources/creating-resources",
    width: 1440,
    height: 900,
    dark: true,
    fullPage: true,
  },
  {
    name: "creating-resources-rust-light-1440.png",
    path: "/vi/docs/rust/0.x/resources/creating-resources",
    width: 1440,
    height: 900,
    dark: false,
    fullPage: true,
  },
  {
    name: "creating-resources-rust-dark-390.png",
    path: "/vi/docs/rust/0.x/resources/creating-resources",
    width: 390,
    height: 844,
    dark: true,
    fullPage: true,
  },
  {
    name: "creating-resources-go-dark-1440.png",
    path: "/vi/docs/go/0.x/resources/creating-resources",
    width: 1440,
    height: 900,
    dark: true,
    fullPage: true,
  },
  {
    name: "creating-resources-go-light-1440.png",
    path: "/vi/docs/go/0.x/resources/creating-resources",
    width: 1440,
    height: 900,
    dark: false,
    fullPage: true,
  },
  {
    name: "creating-resources-go-dark-390.png",
    path: "/vi/docs/go/0.x/resources/creating-resources",
    width: 390,
    height: 844,
    dark: true,
    fullPage: true,
  },
  {
    name: "search-open-dark-1440.png",
    path: "/vi/docs/rust/0.x/resources",
    width: 1440,
    height: 900,
    dark: true,
    fullPage: false,
    searchQuery: "khong dau",
  },
  {
    name: "search-open-light-1440.png",
    path: "/vi/docs/rust/0.x/resources",
    width: 1440,
    height: 900,
    dark: false,
    fullPage: false,
    searchQuery: "khong dau",
  },
  {
    name: "search-open-dark-390.png",
    path: "/vi/docs/rust/0.x/resources",
    width: 390,
    height: 844,
    dark: true,
    fullPage: false,
    searchQuery: "khong dau",
  },
  {
    name: "components-gallery-dark-1440.png",
    path: "/vi/docs/rust/0.x/components",
    width: 1440,
    height: 900,
    dark: true,
    fullPage: true,
  },
  {
    name: "components-gallery-light-1440.png",
    path: "/vi/docs/rust/0.x/components",
    width: 1440,
    height: 900,
    dark: false,
    fullPage: true,
  },
  {
    name: "components-gallery-dark-390.png",
    path: "/vi/docs/rust/0.x/components",
    width: 390,
    height: 844,
    dark: true,
    fullPage: true,
  },
  {
    name: "component-text-input-dark-1440.png",
    path: "/vi/docs/rust/0.x/forms/text-input",
    width: 1440,
    height: 900,
    dark: true,
    fullPage: true,
  },
  {
    name: "component-text-input-light-1440.png",
    path: "/vi/docs/rust/0.x/forms/text-input",
    width: 1440,
    height: 900,
    dark: false,
    fullPage: true,
  },
  {
    name: "component-text-input-dark-390.png",
    path: "/vi/docs/rust/0.x/forms/text-input",
    width: 390,
    height: 844,
    dark: true,
    fullPage: true,
  },
];

mkdirSync(SHOTS_DIR, { recursive: true });
const server = createSiteServer();
await new Promise((ok) => server.listen(PORT, "127.0.0.1", ok));

const browser = await chromium.launch();
try {
  for (const shot of SHOTS) {
    const context = await browser.newContext({
      viewport: { width: shot.width, height: shot.height },
      colorScheme: shot.dark ? "dark" : "light",
      reducedMotion: "reduce",
    });
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", (err) => errors.push(err.message));
    await page.addInitScript((isDark) => {
      window.localStorage.setItem("tinoleaf:theme", isDark ? "dark" : "light");
      window.__cspCount = 0;
      document.addEventListener("securitypolicyviolation", () => {
        window.__cspCount += 1;
      });
    }, shot.dark);

    await page.goto(`http://127.0.0.1:${PORT}${shot.path}`, { waitUntil: "networkidle" });
    await page.evaluate(() => document.fonts.ready);

    if (shot.searchQuery) {
      await page.keyboard.press("Control+k");
      const dialog = page.locator("[data-docs-search-dialog]");
      await dialog.waitFor({ state: "visible" });
      await dialog.locator('input[role="combobox"]').fill(shot.searchQuery);
      await dialog.locator('[role="option"]').first().waitFor({ state: "visible" });
    }

    const check = await page.evaluate(() => ({
      cspCount: window.__cspCount ?? 0,
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
      theme: document.documentElement.dataset.theme,
      brokenImages: Array.from(document.querySelectorAll("img"))
        .filter((img) => !img.complete || img.naturalWidth === 0)
        .map((img) => img.getAttribute("src")),
    }));

    if (errors.length || check.cspCount > 0 || check.brokenImages.length > 0) {
      throw new Error(
        `${shot.name}: pageErrors=${errors.length}, cspViolations=${check.cspCount}, brokenImages=${JSON.stringify(check.brokenImages)}`,
      );
    }
    if (check.scrollWidth > check.innerWidth) {
      throw new Error(`${shot.name}: horizontal overflow (${check.scrollWidth} > ${check.innerWidth})`);
    }
    await page.screenshot({ path: join(SHOTS_DIR, shot.name), fullPage: shot.fullPage });
    console.log(`captured ${shot.name} (theme=${check.theme}, ${check.scrollWidth}/${check.innerWidth})`);
    await context.close();
  }
} finally {
  await browser.close();
  server.close();
}
