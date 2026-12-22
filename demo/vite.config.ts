// Vite & Vitest config for @tinoleaf/demo: builds static bundle under base "/demo/" with hashed assets in
// "/demo/assets/", dissolves the pure tino-ui barrel so Three.js and heavy lazy chunks never inflate initial load,
// and keeps assetsInlineLimit at 0 so self-hosted fonts conform to CSP `font-src 'self'`.
import { fileURLToPath } from "node:url";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

const schemaDir = fileURLToPath(new URL("../schema/v1", import.meta.url));
const rendererSrcDir = fileURLToPath(new URL("../renderer/src", import.meta.url));
const tinoUiEntry = fileURLToPath(new URL("../renderer/src/tino-ui/index.ts", import.meta.url));

export default defineConfig({
  base: "/demo/",
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      "@tino/ui": tinoUiEntry,
      "@renderer": rendererSrcDir,
      "@schema": schemaDir,
    },
  },
  server: {
    port: Number(process.env.PORT ?? 3760),
    strictPort: true,
  },
  build: {
    target: "es2022",
    outDir: "dist",
    assetsDir: "assets",
    emptyOutDir: true,
    assetsInlineLimit: 0,
    modulePreload: false,
    rolldownOptions: {
      treeshake: {
        moduleSideEffects: (id) => !id.replace(/\\/g, "/").endsWith("/src/tino-ui/index.ts"),
      },
    },
  },
  test: {
    environment: "jsdom",
    include: ["src/**/*.test.{ts,tsx}", "scripts/**/*.test.mjs"],
    setupFiles: ["src/test-setup.ts"],
    restoreMocks: true,
  },
});
