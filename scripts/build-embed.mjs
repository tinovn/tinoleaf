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
import { cpSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";

export const root = fileURLToPath(new URL("..", import.meta.url));
export const distDir = join(root, "crates/tinoleaf-react/dist");
/** The Go module's copy of distDir, byte for byte. */
export const goDistDir = join(root, "go/dist");
/** The PHP package's copy of distDir, byte for byte. */
export const phpDistDir = join(root, "php/dist");
const rendererDir = join(root, "renderer");
/** tinoleaf.js after gzip, in bytes (plan tds-04 P6; raised from 250 000 for the 0.3 list and page features). */
const JS_GZIP_BUDGET = 275_000;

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

const gzipSize = (path) => gzipSync(readFileSync(path), { level: 9 }).length;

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
  for (const entry of ["tinoleaf.js", "tinoleaf.css"]) statSync(join(outDir, entry));
  // The shell loads tinoleaf.js with a cache-busting query; a chunk importing "../tinoleaf.js" gets a second copy
  // of the entry, which mounts the app again and wipes what the user typed. Chunks must not import the entry.
  for (const f of filesOf(outDir).filter((f) => f.startsWith("chunks/") && f.endsWith(".js"))) {
    if (/from\s*["']\.\.\/tinoleaf\.js["']|import\s*\(\s*["']\.\.\/tinoleaf\.js["']/.test(readFileSync(join(outDir, f), "utf8"))) {
      throw new Error(`${f} imports ../tinoleaf.js: keep modules shared with the entry out of lazy chunks`);
    }
  }
  const jsGzip = gzipSize(join(outDir, "tinoleaf.js"));
  if (jsGzip > JS_GZIP_BUDGET) {
    throw new Error(`tinoleaf.js is ${jsGzip} bytes after gzip, over the budget of ${JS_GZIP_BUDGET}`);
  }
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
