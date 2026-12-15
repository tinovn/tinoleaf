// Renderer build: entry ES module tinoleaf.js (+ lazy chunks/ loaded on demand via dynamic import), one
// tinoleaf.css (+ fonts/), the files every Tinoleaf server serves under /vendor/tinoleaf/
// (schema/v1/http-contract.md §2). No HTML: the server writes the shell.
// Dev: index.html gets the Boot JSON of schema/v1/fixtures/boot.shop.json, and {path}/_* goes to the fixture
// server (pnpm fixtures), which answers like a Tinoleaf server from the same fixtures.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig, type Plugin } from "vitest/config";

const schemaDir = fileURLToPath(new URL("../schema/v1", import.meta.url));
const boot = JSON.parse(readFileSync(`${schemaDir}/fixtures/boot.shop.json`, "utf8")) as { panel: { path: string } };
const fixturePort = Number(process.env.FIXTURE_PORT ?? 47601);

const escapeAttr = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** Dev only: put the Boot fixture into data-boot of index.html, as a server does in its shell. */
function devBoot(): Plugin {
  return {
    name: "tinoleaf-dev-boot",
    apply: "serve",
    transformIndexHtml: (html) => html.replace("%TINOLEAF_BOOT%", escapeAttr(JSON.stringify(boot))),
  };
}

export default defineConfig({
  plugins: [react(), tailwindcss(), devBoot()],
  resolve: { alias: { "@schema": schemaDir } },
  // Relative URLs in tinoleaf.css (fonts/…) resolve against wherever the server mounts the bundle.
  base: "./",
  server: {
    port: Number(process.env.PORT ?? 47600),
    strictPort: true,
    proxy: { [`^${boot.panel.path}/_`]: { target: `http://127.0.0.1:${fixturePort}` } },
  },
  build: {
    target: "es2022",
    outDir: "dist",
    emptyOutDir: true,
    // CSP font-src 'self' and img-src 'self' data: — never inline fonts as data: URLs.
    assetsInlineLimit: 0,
    cssCodeSplit: false,
    modulePreload: false,
    rolldownOptions: {
      input: "src/main.tsx",
      output: {
        entryFileNames: "tinoleaf.js",
        chunkFileNames: "chunks/[name]-[hash].js",
        assetFileNames: (asset) =>
          asset.names.some((n) => n.endsWith(".css")) ? "tinoleaf.css" : "fonts/[name][extname]",
      },
    },
  },
  test: {
    environment: "jsdom",
    include: ["src/**/*.test.{ts,tsx}", "dev/**/*.test.mjs"],
    setupFiles: ["src/test-setup.ts"],
    restoreMocks: true,
  },
});
