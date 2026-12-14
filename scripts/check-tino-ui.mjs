#!/usr/bin/env node
// Renderer guard, part of `pnpm -C renderer lint` and CI:
//  1. renderer/src/tino-ui matches tino-ui.lock.json, from a release tag (no --allow-rc): check-tino-ui.mjs of
//     the copy itself (tinovn/tino-design-system).
//  2. No Tino brand assets or names in renderer/ and the embedded bundle: Tinoleaf has its own neutral brand.
//  3. No colour hex codes outside tino.css: colours come from tino-ui tokens.
import { spawnSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const tinoUi = join(root, "renderer/src/tino-ui");
const errors = [];

const check = spawnSync(process.execPath, [join(tinoUi, "check-tino-ui.mjs"), tinoUi], { stdio: "inherit" });
if (check.status !== 0) errors.push("renderer/src/tino-ui does not match its lock (see above)");

const SKIP = new Set(["node_modules", ".vite", "test-results", "playwright-report", "coverage"]);
const TEXT = /\.(ts|tsx|mjs|js|css|html|json|svg)$/;
function walk(dir) {
  if (!existsSync(dir)) return [];
  return readdirSync(dir).flatMap((name) => {
    if (SKIP.has(name)) return [];
    const path = join(dir, name);
    return statSync(path).isDirectory() ? walk(path) : TEXT.test(name) ? [path] : [];
  });
}

const BRAND = /logo-tino|\/assets\/brand|mascot|tino-hero|Tino Group|tino\.vn/i;
const brandFiles = [...walk(join(root, "renderer")), ...walk(join(root, "crates/tinoleaf-react/dist"))].filter(
  (p) => !p.endsWith("check-tino-ui.mjs"),
);
for (const path of brandFiles) {
  const lines = readFileSync(path, "utf8").split("\n");
  lines.forEach((line, i) => {
    if (BRAND.test(line)) errors.push(`${relative(root, path)}:${i + 1}: Tino brand asset or name`);
  });
}

const HEX = /#[0-9a-fA-F]{3,8}\b/;
const sources = walk(join(root, "renderer/src")).filter((p) => !p.startsWith(tinoUi) && /\.(tsx?|css)$/.test(p));
for (const path of sources) {
  readFileSync(path, "utf8")
    .split("\n")
    .forEach((line, i) => {
      if (HEX.test(line)) errors.push(`${relative(root, path)}:${i + 1}: colour hex code (use a tino-ui token)`);
    });
}

if (errors.length) {
  process.stderr.write(`check-tino-ui (renderer):\n${errors.map((e) => `  - ${e}`).join("\n")}\n`);
  process.exit(1);
}
process.stdout.write(`check-tino-ui (renderer): brand and colour guard clean (${brandFiles.length} files)\n`);
