// Renderer build: the Vite preset host applications also use (vite/preset.mjs) with src/entry.ts, giving the files
// every Tinoleaf server serves under /vendor/tinoleaf/ (schema/v1/http-contract.md §2).
// Dev: index.html gets the Boot JSON of schema/v1/fixtures/boot.shop.json, and {path}/_* goes to the fixture
// server (pnpm fixtures), which answers like a Tinoleaf server from the same fixtures. Only dev reads files outside
// this folder: `vite build` works on a copy of renderer/ alone.
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { defineConfig, mergeConfig, type Plugin } from "vitest/config";
import { tinoleafVite } from "./vite/preset.mjs";

const bootFile = fileURLToPath(new URL("../schema/v1/fixtures/boot.shop.json", import.meta.url));
const fixturePort = Number(process.env.FIXTURE_PORT ?? 47601);

const escapeAttr = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** Dev only: put the Boot fixture into data-boot of index.html, as a server does in its shell. */
function devBoot(): Plugin {
  return {
    name: "tinoleaf-dev-boot",
    apply: "serve",
    config() {
      if (!existsSync(bootFile)) return;
      const boot = JSON.parse(readFileSync(bootFile, "utf8")) as { panel: { path: string } };
      return { server: { proxy: { [`^${boot.panel.path}/_`]: { target: `http://127.0.0.1:${fixturePort}` } } } };
    },
    transformIndexHtml: (html) =>
      html.replace("%TINOLEAF_BOOT%", escapeAttr(JSON.stringify(JSON.parse(readFileSync(bootFile, "utf8"))))),
  };
}

export default mergeConfig(
  tinoleafVite({ entry: "src/entry.ts", root: fileURLToPath(new URL(".", import.meta.url)) }),
  defineConfig({
    plugins: [devBoot()],
    server: { port: Number(process.env.PORT ?? 47600), strictPort: true },
    test: {
      environment: "jsdom",
      include: ["src/**/*.test.{ts,tsx}", "dev/**/*.test.mjs"],
      testTimeout: 15_000,
      setupFiles: ["src/test-setup.ts"],
      restoreMocks: true,
    },
  }),
);
