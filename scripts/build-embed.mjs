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
import { createRequire } from "node:module";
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
const rendererRequire = createRequire(join(rendererDir, "package.json"));
const { parseAst } = rendererRequire("vite");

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

function walkAst(node, visit) {
  if (!node || typeof node !== "object") return;
  if (Array.isArray(node)) {
    for (const item of node) walkAst(item, visit);
    return;
  }
  if (typeof node.type === "string") {
    visit(node);
  }
  for (const [key, value] of Object.entries(node)) {
    if (key === "start" || key === "end" || key === "loc" || key === "range") continue;
    if (value && typeof value === "object") {
      walkAst(value, visit);
    }
  }
}

function readDynamicImportSpecifier(sourceNode, fromFile) {
  if (sourceNode?.type === "Literal" && typeof sourceNode.value === "string") {
    return sourceNode.value;
  }
  if (
    sourceNode?.type === "TemplateLiteral" &&
    Array.isArray(sourceNode.expressions) &&
    sourceNode.expressions.length === 0 &&
    Array.isArray(sourceNode.quasis) &&
    sourceNode.quasis.length === 1 &&
    typeof sourceNode.quasis[0]?.value?.cooked === "string"
  ) {
    return sourceNode.quasis[0].value.cooked;
  }
  throw new Error(
    `${fromFile} uses dynamic import() with a non-static string argument (${sourceNode?.type ?? "unknown"})`,
  );
}

/**
 * Parses an ES module with Vite's ESTree parser (`parseAst`) and extracts static (`ImportDeclaration`,
 * `ExportNamedDeclaration` / `ExportAllDeclaration` with `source`) and dynamic (`ImportExpression`) specifiers.
 */
export function parseModuleImports(source, fromFile = "<module>") {
  const ast = parseAst(source);
  const staticSet = new Set();
  const dynamicSet = new Set();

  walkAst(ast, (node) => {
    if (node.type === "ImportDeclaration") {
      if (typeof node.source?.value === "string") {
        staticSet.add(node.source.value);
      }
      return;
    }
    if (
      (node.type === "ExportNamedDeclaration" || node.type === "ExportAllDeclaration") &&
      node.source !== null &&
      node.source !== undefined
    ) {
      if (typeof node.source.value === "string") {
        staticSet.add(node.source.value);
      }
      return;
    }
    if (node.type === "ImportExpression") {
      dynamicSet.add(readDynamicImportSpecifier(node.source, fromFile));
    }
  });

  return {
    staticImports: [...staticSet],
    dynamicImports: [...dynamicSet],
  };
}

function resolveBundleSpecifier(fromFile, specifier) {
  if (!specifier.startsWith("./") && !specifier.startsWith("../")) {
    throw new Error(
      `${fromFile} uses non-relative import "${specifier}": bundle imports must be relative for CDN and subpath hosting`,
    );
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
 * 2. Every static and dynamic import in `tinoleaf.js` and `chunks/*.js` is a static relative string existing in `outDir`.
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
    const parsed = parseModuleImports(readFileSync(join(outDir, file), "utf8"), file);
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
