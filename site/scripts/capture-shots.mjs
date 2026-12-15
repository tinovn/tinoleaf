// Captures full-page screenshots of site/out served with production CSP headers at 1920, 1440 and 390
// (plus `/` dark theme at 1440) for visual review.
import { mkdirSync } from "node:fs";
import { join, resolve } from "node:path";
import { chromium } from "@playwright/test";
import { createSiteServer } from "./serve-out.mjs";

const PORT = Number(process.env.E2E_PORT ?? 3621);
const SHOTS_DIR = resolve(process.env.SHOTS_DIR ?? "shots");

const SHOTS = [
  { name: "home-en-1920.png", path: "/", width: 1920, height: 1080, dark: false },
  { name: "home-en-1440.png", path: "/", width: 1440, height: 900, dark: false },
  { name: "home-en-390.png", path: "/", width: 390, height: 844, dark: false },
  { name: "home-en-dark-1440.png", path: "/", width: 1440, height: 900, dark: true },
  { name: "home-vi-1920.png", path: "/vi", width: 1920, height: 1080, dark: false },
  { name: "home-vi-1440.png", path: "/vi", width: 1440, height: 900, dark: false },
  { name: "home-vi-390.png", path: "/vi", width: 390, height: 844, dark: false },
  { name: "docs-quickstart-en-1920.png", path: "/docs/quickstart", width: 1920, height: 1080, dark: false },
  { name: "docs-quickstart-en-1440.png", path: "/docs/quickstart", width: 1440, height: 900, dark: false },
  { name: "docs-quickstart-en-390.png", path: "/docs/quickstart", width: 390, height: 844, dark: false },
  { name: "docs-quickstart-vi-1920.png", path: "/vi/docs/quickstart", width: 1920, height: 1080, dark: false },
  { name: "docs-quickstart-vi-1440.png", path: "/vi/docs/quickstart", width: 1440, height: 900, dark: false },
  { name: "docs-quickstart-vi-390.png", path: "/vi/docs/quickstart", width: 390, height: 844, dark: false },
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
    const cspCount = await page.evaluate(() => window.__cspCount ?? 0);
    if (errors.length || cspCount > 0) {
      throw new Error(`${shot.name}: pageErrors=${errors.length}, cspViolations=${cspCount}`);
    }
    await page.screenshot({ path: join(SHOTS_DIR, shot.name), fullPage: true });
    console.log(`captured ${shot.name}`);
    await context.close();
  }
} finally {
  await browser.close();
  server.close();
}
