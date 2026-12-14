// Tinoleaf site: Home + Docs, built to static files (no prerender yet). It runs under a `'self'`-only CSP:
// no inline script, fonts are files (never data: URLs). tino-ui is read from the renderer's copy, and the Rust
// samples come from examples/shop at build time (scripts/extract-snippets.mjs).
import { fileURLToPath } from "node:url";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import { shopSnippets } from "./scripts/extract-snippets.mjs";

export default defineConfig({
  plugins: [react(), tailwindcss(), shopSnippets()],
  resolve: {
    alias: { "@tino/ui": fileURLToPath(new URL("../renderer/src/tino-ui/index.ts", import.meta.url)) },
  },
  build: {
    target: "es2022",
    outDir: "dist",
    emptyOutDir: true,
    assetsInlineLimit: 0,
  },
  server: { port: Number(process.env.PORT ?? 47610), strictPort: true },
});
