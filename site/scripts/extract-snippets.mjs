// Rust samples of the docs come from the real files of examples/shop, between `// docs:start <id>` and
// `// docs:end` (markers may nest; marker lines never show). The Vite plugin serves them as
// `virtual:shop-snippets` and fails the build when a page asks for `snippet("<id>")` that has no marker,
// so a sample cannot drift from code that compiles and is tested.
// `node scripts/extract-snippets.mjs` lists the ids found.
import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const SHOP = fileURLToPath(new URL("../../examples/shop", import.meta.url));
const VIRTUAL = "virtual:shop-snippets";
const START = /^\s*\/\/ docs:start ([a-z0-9-]+)\s*$/;
const END = /^\s*\/\/ docs:end\s*$/;

function rustFiles(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return entry.name === "target" ? [] : rustFiles(path);
    return entry.name.endsWith(".rs") ? [path] : [];
  });
}

/** Removes the indentation every non-empty line shares. */
function dedent(lines) {
  const indents = lines.filter((l) => l.trim()).map((l) => l.length - l.trimStart().length);
  const cut = indents.length ? Math.min(...indents) : 0;
  return lines.map((l) => l.slice(cut)).join("\n");
}

export function extractSnippets(root = SHOP) {
  const snippets = {};
  for (const path of rustFiles(join(root, "src")).concat(rustFiles(join(root, "tests")))) {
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

export function shopSnippets() {
  let snippets;
  return {
    name: "tinoleaf-shop-snippets",
    buildStart() {
      snippets = extractSnippets();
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
      return null;
    },
  };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  for (const [id, { file, code }] of Object.entries(extractSnippets())) {
    console.log(`${id}\t${file}\t${code.split("\n").length} lines`);
  }
}
