// Playwright E2E config for `@tinoleaf/demo` (default port 3761; industry workers override via E2E_PORT=3762..3764).
// Serves `demo/dist` through `scripts/preview-server.mjs` with the exact production CSP and SPA fallback rules.
import { dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig, devices } from "@playwright/test";

const here = dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.E2E_PORT ?? process.env.DEMO_PORT ?? 3761);

export default defineConfig({
  testDir: here,
  fullyParallel: false,
  workers: 1,
  retries: 0,
  forbidOnly: Boolean(process.env.CI),
  reporter: "list",
  timeout: 45_000,
  use: {
    baseURL: `http://127.0.0.1:${PORT}`,
    locale: "vi-VN",
    timezoneId: "Asia/Ho_Chi_Minh",
    trace: "retain-on-failure",
  },
  webServer: {
    command: `node scripts/preview-server.mjs --port ${PORT}`,
    cwd: `${here}/..`,
    url: `http://127.0.0.1:${PORT}/demo`,
    reuseExistingServer: !process.env.CI,
    timeout: 15_000,
  },
  projects: [
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"] },
    },
  ],
});
