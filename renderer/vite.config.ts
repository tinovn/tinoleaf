// Renderer build: thin entry ES module tinoleaf.js -> hashed chunks/app-<hash>.js (+ lazy chunks/ loaded on demand
// via dynamic import), one tinoleaf.css (+ fonts/), the files every Tinoleaf server serves under /vendor/tinoleaf/
// (schema/v1/http-contract.md §2). No HTML: the server writes the shell.
// Dev: index.html gets the Boot JSON of schema/v1/fixtures/boot.shop.json, and {path}/_* goes to the fixture
// server (pnpm fixtures), which answers like a Tinoleaf server from the same fixtures.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig, type Plugin } from "vitest/config";

const schemaDir = fileURLToPath(new URL("../schema/v1", import.meta.url));
const entryFile = fileURLToPath(new URL("./src/entry.ts", import.meta.url)).replace(/\\/g, "/");
const tinoUiBarrel = fileURLToPath(new URL("./src/tino-ui/index.ts", import.meta.url)).replace(/\\/g, "/");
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

/**
 * Keeps `tinoleaf.js` (`src/entry.ts`) as a one-line static import while consolidating every module statically
 * reachable from the initial boot into a single hashed `chunks/app-<hash>.js` chunk. Lazy chunks loaded via
 * dynamic `import()` stay separate and import shared code from `./app-<hash>.js` instead of `../tinoleaf.js`.
 */
function eagerAppChunkGroup() {
  let eager: Set<string> | null = null;
  const norm = (id: string) => id.replace(/\\/g, "/");

  return {
    debugName: "eager-app",
    name(moduleId: string, ctx: { getModuleInfo(id: string): { importedIds: readonly string[] } | null }) {
      const normalized = norm(moduleId);
      if (normalized === entryFile || normalized === tinoUiBarrel) return null;
      if (moduleId === "rolldown:runtime" || moduleId.startsWith("\0")) return "app";

      if (!eager) {
        eager = new Set<string>();
        const queue: string[] = [entryFile];
        while (queue.length > 0) {
          const current = queue.shift()!;
          const info = ctx.getModuleInfo(current);
          if (!info) continue;
          const currentNorm = norm(current);
          if (currentNorm === tinoUiBarrel) continue;
          for (const imported of info.importedIds) {
            const importedNorm = norm(imported);
            if (importedNorm !== entryFile && !eager.has(importedNorm)) {
              eager.add(importedNorm);
              queue.push(imported);
            }
          }
        }
      }

      return eager.has(normalized) ? "app" : null;
    },
  };
}

export default defineConfig({
  plugins: [react(), tailwindcss(), devBoot()],
  resolve: { alias: { "@schema": schemaDir } },
  // Relative URLs in tinoleaf.css (fonts/…) and chunks/ resolve against wherever the server mounts the bundle.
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
      input: "src/entry.ts",
      // Dissolve the pure tino-ui re-export barrel so components only used by lazy chunks (charts, English labels)
      // move into their lazy chunks instead of staying pinned in the initial app chunk.
      treeshake: {
        moduleSideEffects: (id) => !id.replace(/\\/g, "/").endsWith("/src/tino-ui/index.ts"),
      },
      output: {
        entryFileNames: "tinoleaf.js",
        chunkFileNames: "chunks/[name]-[hash].js",
        codeSplitting: {
          groups: [eagerAppChunkGroup()],
        },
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
    testTimeout: 15_000,
  },
});
