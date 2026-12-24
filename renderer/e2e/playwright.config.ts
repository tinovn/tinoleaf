// e2e against the real Shop app (examples/shop). scripts/e2e.sh builds and embeds the renderer, builds Shop,
// starts it with examples/shop/scripts/run-shop-e2e.sh on E2E_PORT, then runs this; it is a linuxtest job:
//   ~/bin/rtest env CI=1 E2E_PORT=3600 bash scripts/e2e.sh </dev/null
// CI runs all of it on every pull request (.github/workflows/ci-e2e.yml), so a release never goes out with one red.
// One worker and no retry: the specs share one server (sessions, login throttle, seeded rows), and a spec that
// only passes on a second try is a failure.
import { defineConfig, devices } from "@playwright/test";

const PORT = Number(process.env.E2E_PORT ?? 3600);

export default defineConfig({
  testDir: ".",
  fullyParallel: false,
  workers: 1,
  retries: 0,
  forbidOnly: Boolean(process.env.CI),
  reporter: "list",
  // Twice the usual limit: the machine that runs this also runs other builds.
  timeout: 60_000,
  use: {
    baseURL: `http://127.0.0.1:${PORT}`,
    locale: "vi-VN",
    timezoneId: "Asia/Ho_Chi_Minh",
    trace: "retain-on-failure",
  },
  projects: [
    { name: "setup", testMatch: /signed-in\.setup\.ts/ },
    { name: "chromium", use: { ...devices["Desktop Chrome"] }, dependencies: ["setup"] },
  ],
});
