// Rust and Go samples of the docs come from the real files of examples/shop and go/examples/shop, between
// `// docs:start <id>` and `// docs:end` (markers may nest; marker lines never show). The Vite plugin serves
// them as `virtual:shop-snippets` (Rust under `<id>`, Go under `go:<id>`) and fails the build when a page asks
// for a sample that has no marker, so samples cannot drift from code that compiles and is tested.
// `node scripts/extract-snippets.mjs` lists the ids found.
import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const SHOP = fileURLToPath(new URL("../../examples/shop", import.meta.url));
const GO_SHOP = fileURLToPath(new URL("../../go/examples/shop", import.meta.url));
const VIRTUAL = "virtual:shop-snippets";
const START = /^\s*\/\/ docs:start ([a-z0-9-]+)\s*$/;
const END = /^\s*\/\/ docs:end\s*$/;
const SKIP_DIRS = new Set(["target", "node_modules", "storage", "public", "dist"]);

function sourceFiles(dir, ext) {
  return readdirSync(dir, { withFileTypes: true })
    .sort((a, b) => a.name.localeCompare(b.name))
    .flatMap((entry) => {
      const path = join(dir, entry.name);
      if (entry.isDirectory()) return SKIP_DIRS.has(entry.name) ? [] : sourceFiles(path, ext);
      return entry.name.endsWith(ext) ? [path] : [];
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

export function extractAllSnippets() {
  const all = { ...extractSnippets(SHOP) };
  for (const [id, entry] of Object.entries(extractGoSnippets(GO_SHOP))) {
    all[`go:${id}`] = entry;
  }
  return all;
}

export function shopSnippets() {
  let snippets;
  return {
    name: "tinoleaf-shop-snippets",
    buildStart() {
      snippets = extractAllSnippets();
    },
    resolveId: (id) => (id === VIRTUAL ? `\0${VIRTUAL}` : null),
    load(id) {
      if (id !== `\0${VIRTUAL}`) return null;
      return `export const SNIPPETS = ${JSON.stringify(snippets)};`;
    },
    transform(code, id) {
      if (id.includes("node_modules") || !/\.tsx?$/.test(id)) return null;
      for (const [, name] of code.matchAll(/\bsnippet\("([^"]+)"\)/g)) {
        if (!snippets[name]) this.error(`no "// docs:start ${name}" in examples/shop (asked by ${id})`);
      }
      for (const [, name] of code.matchAll(/\bgoSnippet\("([^"]+)"\)/g)) {
        if (!snippets[`go:${name}`]) this.error(`no "// docs:start ${name}" in go/examples/shop (asked by ${id})`);
      }
      for (const [, name] of code.matchAll(/\bdualSnippet\("([^"]+)"\)/g)) {
        if (!snippets[name]) this.error(`no "// docs:start ${name}" in examples/shop (asked by ${id})`);
        if (!snippets[`go:${name}`]) this.error(`no "// docs:start ${name}" in go/examples/shop (asked by ${id})`);
      }
      return null;
    },
  };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  for (const [id, { file, code }] of Object.entries(extractAllSnippets())) {
    console.log(`${id}\t${file}\t${code.split("\n").length} lines`);
  }
}
