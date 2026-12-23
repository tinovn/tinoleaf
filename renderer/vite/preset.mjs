// Vite preset for a bundle that a Tinoleaf server can serve under /vendor/tinoleaf/ (schema/v1/http-contract.md §2):
// thin entry tinoleaf.js -> hashed chunks/app-<hash>.js (+ lazy chunks/ loaded on demand via dynamic import), one
// tinoleaf.css (+ fonts/). No HTML: the server writes the shell. Used by vite.config.ts of the renderer and by host
// applications (`@tinoleaf/renderer/vite`). Plain JavaScript: Node does not run TypeScript from node_modules.
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";

const norm = (id) => id.replace(/\\/g, "/");
const tinoUiBarrel = norm(fileURLToPath(new URL("../src/tino-ui/index.ts", import.meta.url)));

/**
 * Keeps `tinoleaf.js` (the entry module) as a thin static import while consolidating every module statically
 * reachable from the initial boot into a single hashed `chunks/app-<hash>.js` chunk. Lazy chunks loaded via
 * dynamic `import()` stay separate and import shared code from `./app-<hash>.js` instead of `../tinoleaf.js`.
 */
function eagerAppChunkGroup(entryFile) {
  let eager = null;

  return {
    debugName: "eager-app",
    name(moduleId, ctx) {
      const normalized = norm(moduleId);
      if (normalized === entryFile || normalized === tinoUiBarrel) return null;
      if (moduleId === "rolldown:runtime" || moduleId.startsWith("\0")) return "app";

      if (!eager) {
        eager = new Set();
        const queue = [entryFile];
        while (queue.length > 0) {
          const current = queue.shift();
          const info = ctx.getModuleInfo(current);
          if (!info) continue;
          if (norm(current) === tinoUiBarrel) continue;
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

/** @type {import("./preset.mjs").tinoleafVite} */
export function tinoleafVite({ entry, outDir = "dist", root = process.cwd() }) {
  return {
    root,
    plugins: [react(), tailwindcss()],
    // One React for the panel and the components of the host application.
    resolve: { dedupe: ["react", "react-dom"] },
    // Relative URLs in tinoleaf.css (fonts/…) and chunks/ resolve against wherever the server mounts the bundle.
    base: "./",
    build: {
      target: "es2022",
      outDir,
      emptyOutDir: true,
      // CSP font-src 'self' and img-src 'self' data: — never inline fonts as data: URLs.
      assetsInlineLimit: 0,
      cssCodeSplit: false,
      modulePreload: false,
      rolldownOptions: {
        input: entry,
        // Dissolve the pure tino-ui re-export barrel so components only used by lazy chunks (charts, English labels)
        // move into their lazy chunks instead of staying pinned in the initial app chunk.
        treeshake: {
          moduleSideEffects: (id) => norm(id) !== tinoUiBarrel,
        },
        output: {
          entryFileNames: "tinoleaf.js",
          chunkFileNames: "chunks/[name]-[hash].js",
          codeSplitting: {
            groups: [eagerAppChunkGroup(norm(resolve(root, entry)))],
          },
          assetFileNames: (asset) =>
            asset.names.some((n) => n.endsWith(".css")) ? "tinoleaf.css" : "fonts/[name][extname]",
        },
      },
    },
  };
}
