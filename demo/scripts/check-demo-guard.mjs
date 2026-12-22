#!/usr/bin/env node
// Demo source guard (`pnpm -C demo lint`):
// 1. No Tino brand assets or names in demo/.
// 2. No colour hex codes (#rgb / #rrggbb) in demo/src/**/*.{ts,tsx,css}.
// 3. No emoji characters in demo/src/**/*.{ts,tsx}.
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const demoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const SKIP = new Set(["node_modules", "dist", ".vite", "test-results", "playwright-report", "coverage"]);
const TEXT = /\.(ts|tsx|mjs|js|css|html|json|svg)$/;

function walk(dir) {
  if (!existsSync(dir)) return [];
  return readdirSync(dir).flatMap((name) => {
    if (SKIP.has(name)) return [];
    const path = join(dir, name);
    return statSync(path).isDirectory() ? walk(path) : TEXT.test(name) ? [path] : [];
  });
}

const errors = [];
const BRAND = /logo-tino|\/assets\/brand|mascot|tino-hero|Tino Group|tino\.vn/i;
const HEX = /#[0-9a-fA-F]{3,8}\b/;
const EMOJI = /\p{Extended_Pictographic}/u;

const allFiles = walk(demoRoot).filter((p) => !p.endsWith("check-demo-guard.mjs"));
for (const path of allFiles) {
  const lines = readFileSync(path, "utf8").split("\n");
  lines.forEach((line, i) => {
    if (BRAND.test(line)) {
      errors.push(`${relative(demoRoot, path)}:${i + 1}: Tino brand asset or name`);
    }
  });
}

const srcFiles = walk(join(demoRoot, "src"));
for (const path of srcFiles) {
  const lines = readFileSync(path, "utf8").split("\n");
  lines.forEach((line, i) => {
    if (/\.(tsx?|css)$/.test(path) && HEX.test(line)) {
      errors.push(`${relative(demoRoot, path)}:${i + 1}: colour hex code (use tino-ui tokens or RGB helpers)`);
    }
    if (/\.tsx?$/.test(path) && !path.endsWith(".test.ts") && !path.endsWith(".test.tsx") && EMOJI.test(line)) {
      errors.push(`${relative(demoRoot, path)}:${i + 1}: emoji is forbidden in demo declarations and UI`);
    }
  });
}

if (errors.length > 0) {
  process.stderr.write(`check-demo-guard:\n${errors.map((e) => `  - ${e}`).join("\n")}\n`);
  process.exit(1);
}
process.stdout.write(`check-demo-guard: clean (${allFiles.length} files)\n`);
