// Captures full-page screenshots of site/out served with production CSP headers:
//  - /vi at 1920, 1440, 390 in both dark and light themes;
//  - / at 1440 (dark and light);
//  - /vi/docs/quickstart at 1440 (dark and light).
import { mkdirSync } from "node:fs";
import { join, resolve } from "node:path";
import { chromium } from "@playwright/test";
import { createSiteServer } from "./serve-out.mjs";

const PORT = Number(process.env.E2E_PORT ?? 3631);
const SHOTS_DIR = resolve(process.env.SHOTS_DIR ?? "shots");

const SHOTS = [
  { name: "vi-dark-1920.png", path: "/vi", width: 1920, height: 1080, dark: true },
  { name: "vi-light-1920.png", path: "/vi", width: 1920, height: 1080, dark: false },
  { name: "vi-dark-1440.png", path: "/vi", width: 1440, height: 900, dark: true },
  { name: "vi-light-1440.png", path: "/vi", width: 1440, height: 900, dark: false },
  { name: "vi-dark-390.png", path: "/vi", width: 390, height: 844, dark: true },
  { name: "vi-light-390.png", path: "/vi", width: 390, height: 844, dark: false },
  { name: "en-dark-1440.png", path: "/", width: 1440, height: 900, dark: true },
  { name: "en-light-1440.png", path: "/", width: 1440, height: 900, dark: false },
  { name: "docs-vi-quickstart-dark-1440.png", path: "/vi/docs/quickstart", width: 1440, height: 900, dark: true },
  { name: "docs-vi-quickstart-light-1440.png", path: "/vi/docs/quickstart", width: 1440, height: 900, dark: false },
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

    // Scroll to #demo if present so lazy-loaded WebP demo images decode before full-page capture.
    await page.evaluate(async () => {
      const demo = document.getElementById("demo");
      if (demo) {
        demo.scrollIntoView({ behavior: "instant", block: "center" });
        await new Promise((r) => setTimeout(r, 200));
        const imgs = Array.from(document.querySelectorAll("img"));
        await Promise.all(
          imgs.map((img) =>
            img.complete
              ? img.decode().catch(() => undefined)
              : new Promise((resolveImg) => {
                  img.addEventListener("load", resolveImg, { once: true });
                  img.addEventListener("error", resolveImg, { once: true });
                }),
          ),
        );
        window.scrollTo(0, 0);
        await new Promise((r) => setTimeout(r, 100));
      }
    });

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
    await page.screenshot({ path: join(SHOTS_DIR, shot.name), fullPage: true });
    console.log(`captured ${shot.name} (theme=${check.theme}, ${check.scrollWidth}/${check.innerWidth})`);
    await context.close();
  }
} finally {
  await browser.close();
  server.close();
}
