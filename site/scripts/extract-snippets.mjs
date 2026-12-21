// Rust, Go, and PHP samples of the docs come from examples/shop, go/examples/shop, and php/examples/shop,
// between `// docs:start <id>` and `// docs:end` (markers may nest; marker lines never show).
// Run `node scripts/extract-snippets.mjs --write` to validate every snippet reference in site/src and
// site/content/docs and write `site/src/content/snippets.gen.ts` before typecheck, dev, or build.
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const SITE_SRC = fileURLToPath(new URL("../src", import.meta.url));
const DOCS_CONTENT = fileURLToPath(new URL("../content/docs", import.meta.url));
const OUT_FILE = fileURLToPath(new URL("../src/content/snippets.gen.ts", import.meta.url));
const SHOP = fileURLToPath(new URL("../../examples/shop", import.meta.url));
const GO_SHOP = fileURLToPath(new URL("../../go/examples/shop", import.meta.url));
const PHP_SHOP = fileURLToPath(new URL("../../php/examples/shop", import.meta.url));
const START = /^\s*\/\/ docs:start ([a-z0-9-]+)\s*$/;
const END = /^\s*\/\/ docs:end\s*$/;
const SKIP_DIRS = new Set(["target", "node_modules", "vendor", "storage", "public", "dist", ".next", "out"]);

function sourceFiles(dir, ext) {
  return readdirSync(dir, { withFileTypes: true })
    .sort((a, b) => a.name.localeCompare(b.name))
    .flatMap((entry) => {
      const path = join(dir, entry.name);
      if (entry.isDirectory()) return SKIP_DIRS.has(entry.name) ? [] : sourceFiles(path, ext);
      return entry.name.endsWith(ext) ? [path] : [];
    });
}

function siteSourceFiles(dir) {
  return readdirSync(dir, { withFileTypes: true })
    .sort((a, b) => a.name.localeCompare(b.name))
    .flatMap((entry) => {
      const path = join(dir, entry.name);
      if (entry.isDirectory()) return SKIP_DIRS.has(entry.name) ? [] : siteSourceFiles(path);
      return /\.tsx?$/.test(entry.name) && entry.name !== "snippets.gen.ts" ? [path] : [];
    });
}

/** Removes leading/trailing blank lines and the indentation every non-empty line shares. */
function dedent(lines) {
  let start = 0;
  let end = lines.length;
  while (start < end && !lines[start].trim()) start++;
  while (end > start && !lines[end - 1].trim()) end--;
  const trimmed = lines.slice(start, end);
  const indents = trimmed.filter((l) => l.trim()).map((l) => l.length - l.trimStart().length);
  const cut = indents.length ? Math.min(...indents) : 0;
  return trimmed.map((l) => l.slice(cut)).join("\n");
}

function scanSnippets(root, files) {
  const snippets = {};
  for (const path of files) {
    const file = relative(root, path);
    const open = [];
    readFileSync(path, "utf8")
      .split("\n")
      .forEach((line, index) => {
        const start = START.exec(line);
        if (start) {
          if (snippets[start[1]]) throw new Error(`docs:start ${start[1]} twice (${file}:${index + 1})`);
          open.push({ id: start[1], lines: [] });
        } else if (END.test(line)) {
          const done = open.pop();
          if (!done) throw new Error(`docs:end without docs:start (${file}:${index + 1})`);
          snippets[done.id] = { file, code: dedent(done.lines) };
        } else {
          for (const snippet of open) snippet.lines.push(line);
        }
      });
    if (open.length) throw new Error(`docs:start ${open[0].id} without docs:end (${file})`);
  }
  return snippets;
}

export function extractSnippets(root = SHOP) {
  return scanSnippets(root, sourceFiles(join(root, "src"), ".rs").concat(sourceFiles(join(root, "tests"), ".rs")));
}

export function extractGoSnippets(root = GO_SHOP) {
  return scanSnippets(root, sourceFiles(root, ".go"));
}

export function extractPhpSnippets(root = PHP_SHOP) {
  if (!existsSync(root)) return {};
  return scanSnippets(root, sourceFiles(root, ".php"));
}

export function extractAllSnippets() {
  const all = { ...extractSnippets(SHOP) };
  for (const [id, entry] of Object.entries(extractGoSnippets(GO_SHOP))) {
    all[`go:${id}`] = entry;
  }
  for (const [id, entry] of Object.entries(extractPhpSnippets(PHP_SHOP))) {
    all[`php:${id}`] = entry;
  }
  return all;
}

/** Verifies every snippet reference in site/src and site/content/docs resolves to a marker. */
export function validateSnippetRefs(snippets, srcDir = SITE_SRC, docsDir = DOCS_CONTENT) {
  const missing = [];
  for (const file of siteSourceFiles(srcDir)) {
    const code = readFileSync(file, "utf8")
      .split("\n")
      .filter((line) => !/^\s*\/\//.test(line))
      .join("\n");
    const rel = relative(srcDir, file);
    for (const [, name] of code.matchAll(/\bsnippet\("([a-z0-9-]+)"\)/g)) {
      if (!snippets[name]) missing.push(`no "// docs:start ${name}" in examples/shop (asked by ${rel})`);
    }
    for (const [, name] of code.matchAll(/\bgoSnippet\("([a-z0-9-]+)"\)/g)) {
      if (!snippets[`go:${name}`]) missing.push(`no "// docs:start ${name}" in go/examples/shop (asked by ${rel})`);
    }
    for (const [, name] of code.matchAll(/\bphpSnippet\("([a-z0-9-]+)"\)/g)) {
      if (!snippets[`php:${name}`]) missing.push(`no "// docs:start ${name}" in php/examples/shop (asked by ${rel})`);
    }
    for (const [, name] of code.matchAll(/\bdualSnippet\("([a-z0-9-]+)"\)/g)) {
      if (!snippets[name]) missing.push(`no "// docs:start ${name}" in examples/shop (asked by ${rel})`);
      if (!snippets[`go:${name}`]) missing.push(`no "// docs:start ${name}" in go/examples/shop (asked by ${rel})`);
    }
  }
  if (existsSync(docsDir)) {
    for (const file of sourceFiles(docsDir, ".md")) {
      const md = readFileSync(file, "utf8");
      const rel = relative(docsDir, file);
      for (const [, name] of md.matchAll(/^\s*\{\{snippet:([a-z0-9-]+)\}\}\s*$/gm)) {
        if (!snippets[name]) missing.push(`no "// docs:start ${name}" in examples/shop (asked by content/docs/${rel})`);
      }
      for (const [, name] of md.matchAll(/^\s*\{\{go-snippet:([a-z0-9-]+)\}\}\s*$/gm)) {
        if (!snippets[`go:${name}`]) {
          missing.push(`no "// docs:start ${name}" in go/examples/shop (asked by content/docs/${rel})`);
        }
      }
      for (const [, name] of md.matchAll(/^\s*\{\{php-snippet:([a-z0-9-]+)\}\}\s*$/gm)) {
        if (!snippets[`php:${name}`]) {
          missing.push(`no "// docs:start ${name}" in php/examples/shop (asked by content/docs/${rel})`);
        }
      }
    }
  }
  if (missing.length) {
    throw new Error(missing.join("\n"));
  }
}

export function writeSnippetsModule(outFile = OUT_FILE) {
  const snippets = extractAllSnippets();
  validateSnippetRefs(snippets);
  const content = [
    "// Generated by site/scripts/extract-snippets.mjs from examples/shop, go/examples/shop, and php/examples/shop. Do not edit.",
    "export interface ShopSnippet {",
    "  file: string;",
    "  code: string;",
    "}",
    "",
    `export const SNIPPETS: Record<string, ShopSnippet> = ${JSON.stringify(snippets, null, 2)};`,
    "",
  ].join("\n");
  let previous = null;
  try {
    previous = readFileSync(outFile, "utf8");
  } catch {
    // Not generated yet.
  }
  if (previous !== content) {
    writeFileSync(outFile, content, "utf8");
  }
  return snippets;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  if (process.argv.includes("--write")) {
    const snippets = writeSnippetsModule();
    const keys = Object.keys(snippets);
    const goCount = keys.filter((k) => k.startsWith("go:")).length;
    const phpCount = keys.filter((k) => k.startsWith("php:")).length;
    const rustCount = keys.length - goCount - phpCount;
    console.log(
      `site/src/content/snippets.gen.ts: ${keys.length} snippets verified (${rustCount} Rust, ${goCount} Go, ${phpCount} PHP)`,
    );
  } else {
    for (const [id, { file, code }] of Object.entries(extractAllSnippets())) {
      console.log(`${id}\t${file}\t${code.split("\n").length} lines`);
    }
  }
}
