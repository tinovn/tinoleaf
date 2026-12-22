#!/usr/bin/env node
// pnpm build:embed — build renderer/ and put the bundle into crates/tinoleaf-react/dist/, which the crate
// embeds with laravel::embed!("dist"), the same bytes into go/dist/, which the Go module embeds with
// //go:embed dist (Go cannot embed files outside its module folder), and into php/dist/, which the PHP package
// serves. Every Tinoleaf server serves them under /vendor/tinoleaf/.
// dist/BUILD.txt says what was built: versions, the source commit, sizes. Commit the renderer change first,
// then run this on linuxtest (CI builds there too, and scripts/check-dist.mjs compares byte for byte):
//   …/shared/tools/agy-rgen.sh 'TINOLEAF_SOURCE=<commit> pnpm build:embed' crates/tinoleaf-react/dist go/dist php/dist
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { cpSync, existsSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, posix, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";

export const root = fileURLToPath(new URL("..", import.meta.url));
export const distDir = join(root, "crates/tinoleaf-react/dist");
/** The Go module's copy of distDir, byte for byte. */
export const goDistDir = join(root, "go/dist");
/** The PHP package's copy of distDir, byte for byte. */
export const phpDistDir = join(root, "php/dist");
const rendererDir = join(root, "renderer");
/** Initial static JS load (tinoleaf.js + every chunk it imports statically) after gzip, in bytes. */
export const JS_GZIP_BUDGET = 275_000;

/** Every file under `dir`, as sorted `/`-separated paths relative to it. */
export function filesOf(dir) {
  const out = [];
  const walk = (d) => {
    for (const name of readdirSync(d)) {
      const path = join(d, name);
      if (statSync(path).isDirectory()) walk(path);
      else out.push(relative(dir, path).split(sep).join("/"));
    }
  };
  walk(dir);
  return out.sort();
}

export const sha256 = (path) => createHash("sha256").update(readFileSync(path)).digest("hex");

export const gzipSize = (path) => gzipSync(readFileSync(path), { level: 9 }).length;

/**
 * Replaces comments and template text with spaces and string literals with `"__STR_N__"` tokens so ESM import
 * scanning never matches keywords inside strings or comments while still seeing dynamic `import("...")` inside `${...}`.
 */
function maskModuleSource(source) {
  const strings = [];
  let out = "";
  const templateDepths = [];
  let braceDepth = 0;

  for (let i = 0; i < source.length; i++) {
    const ch = source[i];
    const next = source[i + 1] ?? "";

    if (ch === "/" && next === "/") {
      const end = source.indexOf("\n", i + 2);
      if (end === -1) break;
      out += "\n";
      i = end;
      continue;
    }
    if (ch === "/" && next === "*") {
      const end = source.indexOf("*/", i + 2);
      const stop = end === -1 ? source.length : end + 2;
      out += source.slice(i, stop).replace(/[^\n]/g, " ");
      i = stop - 1;
      continue;
    }
    if (ch === '"' || ch === "'") {
      const quote = ch;
      let val = "";
      i++;
      while (i < source.length && source[i] !== quote) {
        if (source[i] === "\\") {
          val += source[i + 1] ?? "";
          i += 2;
        } else {
          val += source[i];
          i++;
        }
      }
      const idx = strings.length;
      strings.push(val);
      out += `"__STR_${idx}__"`;
      continue;
    }
    if (ch === "`") {
      out += " ";
      i = scanTemplateBody(source, i + 1, () => {
        templateDepths.push(braceDepth);
        braceDepth++;
        out += " ";
      }, (chunk) => {
        out += chunk.replace(/[^\n]/g, " ");
      });
      continue;
    }
    if (ch === "{") {
      braceDepth++;
      out += ch;
      continue;
    }
    if (ch === "}" && templateDepths.length > 0 && braceDepth - 1 === templateDepths[templateDepths.length - 1]) {
      braceDepth--;
      templateDepths.pop();
      out += " ";
      i = scanTemplateBody(source, i + 1, () => {
        templateDepths.push(braceDepth);
        braceDepth++;
        out += " ";
      }, (chunk) => {
        out += chunk.replace(/[^\n]/g, " ");
      });
      continue;
    }
    if (ch === "}") {
      braceDepth = Math.max(0, braceDepth - 1);
    }
    out += ch;
  }

  return { masked: out, strings };
}

function scanTemplateBody(source, start, onExprStart, onText) {
  let i = start;
  let text = "";
  while (i < source.length) {
    const ch = source[i];
    if (ch === "\\") {
      text += "  ";
      i += 2;
      continue;
    }
    if (ch === "`") {
      onText(text);
      return i;
    }
    if (ch === "$" && source[i + 1] === "{") {
      onText(text);
      onExprStart();
      return i + 1;
    }
    text += ch;
    i++;
  }
  onText(text);
  return i;
}

/** Extracts static (`import ...`, `export ... from`) and dynamic (`import(...)`) specifiers from an ES module. */
export function parseModuleImports(source) {
  const { masked, strings } = maskModuleSource(source);
  const staticSet = new Set();
  const dynamicSet = new Set();

  for (const m of masked.matchAll(/(?:^|[;\n\r{}])\s*import\s*"__STR_(\d+)__"/g)) {
    staticSet.add(strings[Number(m[1])]);
  }
  for (const m of masked.matchAll(/(?:^|[;\n\r{}])\s*import(?:\s+|(?=[{*]))(?!\()[\w$*{}\s,]+from\s*"__STR_(\d+)__"/g)) {
    staticSet.add(strings[Number(m[1])]);
  }
  for (const m of masked.matchAll(/(?:^|[;\n\r{}])\s*export\s*(?:\*(?:\s+as\s+[\w$]+)?|\{[^}]*\})\s*from\s*"__STR_(\d+)__"/g)) {
    staticSet.add(strings[Number(m[1])]);
  }
  for (const m of masked.matchAll(/(?<![.\w$])import\s*\(\s*"__STR_(\d+)__"\s*\)/g)) {
    dynamicSet.add(strings[Number(m[1])]);
  }

  return {
    staticImports: [...staticSet],
    dynamicImports: [...dynamicSet],
  };
}

function resolveBundleSpecifier(fromFile, specifier) {
  if (!specifier.startsWith("./") && !specifier.startsWith("../")) {
    throw new Error(`${fromFile} uses non-relative import "${specifier}": bundle imports must be relative for CDN and subpath hosting`);
  }
  const clean = specifier.split(/[?#]/, 1)[0];
  const resolved = posix.normalize(posix.join(dirname(fromFile).split(sep).join("/"), clean));
  if (resolved.startsWith("../") || resolved === "..") {
    throw new Error(`${fromFile} imports "${specifier}" outside the bundle directory`);
  }
  return resolved;
}

/**
 * Verifies the built JS module graph in `outDir`:
 * 1. `tinoleaf.js` and `tinoleaf.css` exist, and `tinoleaf.js` delegates into `chunks/`.
 * 2. Every static and dynamic import in `tinoleaf.js` and `chunks/*.js` is relative and exists in `outDir`.
 * 3. No chunk under `chunks/` imports `tinoleaf.js` (the HTML shell loads `tinoleaf.js?id=<hash>`, so importing
 *    `../tinoleaf.js` without that query would evaluate the entry a second time and mount the app twice).
 * 4. The total gzip size of `tinoleaf.js` plus every chunk reachable through static imports is within `budget`.
 */
export function validateBundleGraph(outDir, budget = JS_GZIP_BUDGET) {
  for (const entry of ["tinoleaf.js", "tinoleaf.css"]) {
    if (!existsSync(join(outDir, entry)) || !statSync(join(outDir, entry)).isFile()) {
      throw new Error(`Missing required bundle entry: ${entry}`);
    }
  }

  const allFiles = new Set(filesOf(outDir));
  const jsFiles = [...allFiles].filter((f) => f === "tinoleaf.js" || (f.startsWith("chunks/") && f.endsWith(".js")));
  const parsedByFile = new Map();

  for (const file of jsFiles) {
    const parsed = parseModuleImports(readFileSync(join(outDir, file), "utf8"));
    const resolvedStatic = parsed.staticImports.map((spec) => resolveBundleSpecifier(file, spec));
    const resolvedDynamic = parsed.dynamicImports.map((spec) => resolveBundleSpecifier(file, spec));

    for (const target of [...resolvedStatic, ...resolvedDynamic]) {
      if (file.startsWith("chunks/") && target === "tinoleaf.js") {
        throw new Error(`${file} imports ../tinoleaf.js: keep modules shared with the entry in hashed chunks`);
      }
      if (!allFiles.has(target)) {
        throw new Error(`${file} imports missing bundle file "${target}"`);
      }
    }

    parsedByFile.set(file, { resolvedStatic, resolvedDynamic });
  }

  const entryStatic = parsedByFile.get("tinoleaf.js")?.resolvedStatic ?? [];
  if (!entryStatic.some((target) => target.startsWith("chunks/"))) {
    throw new Error("tinoleaf.js must be a thin entry that statically imports the application chunk under chunks/");
  }

  const initialSet = new Set();
  const queue = ["tinoleaf.js"];
  while (queue.length > 0) {
    const current = queue.shift();
    if (initialSet.has(current)) continue;
    initialSet.add(current);
    const info = parsedByFile.get(current);
    if (!info) continue;
    for (const next of info.resolvedStatic) {
      if (!initialSet.has(next)) queue.push(next);
    }
  }

  const initialFiles = [...initialSet];
  const initialGzip = initialFiles.reduce((sum, file) => sum + gzipSize(join(outDir, file)), 0);
  if (initialGzip > budget) {
    throw new Error(
      `Initial JS load (${initialFiles.join(" + ")}) is ${initialGzip} bytes after gzip, over the budget of ${budget}`,
    );
  }

  return { initialFiles, initialGzip };
}

function sourceCommit() {
  if (process.env.TINOLEAF_SOURCE) return process.env.TINOLEAF_SOURCE;
  try {
    return execFileSync("git", ["rev-parse", "--short", "HEAD"], { cwd: root, stdio: ["ignore", "pipe", "ignore"] })
      .toString()
      .trim();
  } catch {
    return "unknown";
  }
}

/** Build the renderer into `outDir` (emptied first) and write its BUILD.txt. Fails over the size budget. */
export function buildInto(outDir) {
  execFileSync(join(rendererDir, "node_modules/.bin/vite"), ["build", "--outDir", outDir, "--emptyOutDir"], {
    cwd: rendererDir,
    stdio: ["ignore", "inherit", "inherit"],
  });
  const summary = validateBundleGraph(outDir, JS_GZIP_BUDGET);
  const workspace = readFileSync(join(root, "Cargo.toml"), "utf8");
  const tinoUi = readFileSync(join(rendererDir, "src/tino-ui/index.ts"), "utf8");
  const schema = readFileSync(join(rendererDir, "src/schema.ts"), "utf8");
  const lines = [
    `renderer ${workspace.match(/^version = "([^"]+)"/m)[1]}`,
    `schema ${schema.match(/SCHEMA_VERSION = (\d+)/)[1]}`,
    `tino-ui ${tinoUi.match(/TINO_UI_VERSION = "([^"]+)"/)[1]}`,
    `source ${sourceCommit()}`,
    ...filesOf(outDir).map((f) => {
      const path = join(outDir, f);
      return `${f} ${statSync(path).size} bytes, gzip ${gzipSize(path)}`;
    }),
  ];
  writeFileSync(join(outDir, "BUILD.txt"), `${lines.join("\n")}\n`);
  return summary;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const out = join(rendererDir, "dist");
  buildInto(out);
  for (const dir of [distDir, goDistDir, phpDistDir]) {
    rmSync(dir, { recursive: true, force: true });
    cpSync(out, dir, { recursive: true });
  }
  process.stdout.write(readFileSync(join(distDir, "BUILD.txt"), "utf8"));
}
