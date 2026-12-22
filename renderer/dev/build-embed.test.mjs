// @vitest-environment node
// Unit tests for scripts/build-embed.mjs: AST-based static initial-load gzip budget calculation (`parseAst` from vite),
// regex literals containing quotes/backticks before dynamic imports, rejecting non-static dynamic import() arguments,
// forbidding chunks from importing ../tinoleaf.js, and enforcing relative-only bundle imports.
import { randomBytes } from "node:crypto";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { gzipSize, parseModuleImports, validateBundleGraph } from "../../scripts/build-embed.mjs";

const tempDirs = [];

function makeOutDir(files) {
  const dir = mkdtempSync(join(tmpdir(), "tinoleaf-build-embed-test-"));
  tempDirs.push(dir);
  for (const [rel, content] of Object.entries(files)) {
    const full = join(dir, rel);
    mkdirSync(join(full, ".."), { recursive: true });
    writeFileSync(full, content);
  }
  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    rmSync(tempDirs.pop(), { recursive: true, force: true });
  }
});

describe("parseModuleImports", () => {
  it("extracts minified and unminified static and dynamic imports via AST while ignoring strings and comments", () => {
    const code = [
      `// import "../tinoleaf.js";`,
      `/* import { fake } from "./comment.js"; */`,
      `import"./chunks/app-a1b2.js";`,
      `import{a as e,b as t}from"./shared-c3d4.js";`,
      `import*as ns from"./ns-e5f6.js";`,
      `import def,{x}from './def-1111.js';`,
      `export{e as a}from"./reexport-2222.js";`,
      `export*from"./star-3333.js";`,
      `const label = 'import "../tinoleaf.js"';`,
      "const tpl = `from \"../tinoleaf.js\" ${() => import(\"./in-tpl-4444.js\")}`;",
      `const load = () => import("./lazy-5555.js");`,
    ].join("\n");

    const parsed = parseModuleImports(code);
    expect(parsed.staticImports).toEqual([
      "./chunks/app-a1b2.js",
      "./shared-c3d4.js",
      "./ns-e5f6.js",
      "./def-1111.js",
      "./reexport-2222.js",
      "./star-3333.js",
    ]);
    expect(parsed.dynamicImports).toEqual(["./in-tpl-4444.js", "./lazy-5555.js"]);
  });

  it("handles regex literals containing quotes and backticks right before import('./x.js')", () => {
    const minifiedWithQuoteRegex =
      'const r=/["\'`]/,q=/\\/[\\\'"]/g;export const check=(s)=>r.test(s)?import("./x.js"):q.test(s);';
    const parsed = parseModuleImports(minifiedWithQuoteRegex, "chunks/app-1234.js");
    expect(parsed.staticImports).toEqual([]);
    expect(parsed.dynamicImports).toEqual(["./x.js"]);
  });

  it("rejects dynamic import() whose argument is not a static string literal", () => {
    expect(() => parseModuleImports(`const p = "./x.js"; export const f = () => import(p);`, "chunks/bad.js")).toThrow(
      /chunks\/bad\.js uses dynamic import\(\) with a non-static string argument/,
    );
    expect(() =>
      parseModuleImports("export const f = (n) => import(`./${n}.js`);", "chunks/bad-tpl.js"),
    ).toThrow(/chunks\/bad-tpl\.js uses dynamic import\(\) with a non-static string argument/);
  });
});

describe("validateBundleGraph", () => {
  it("sums gzip bytes across tinoleaf.js and all transitive static chunks while excluding lazy dynamic chunks", () => {
    const bigLazyPayload = randomBytes(4096).toString("base64");
    const dir = makeOutDir({
      "tinoleaf.css": "body{margin:0}",
      "tinoleaf.js": `import"./chunks/app-1234.js";`,
      "chunks/app-1234.js": [
        `import{fmt}from"./shared-5678.js";`,
        `export const boot = () => fmt(1);`,
        `export const openLazy = () => import("./dialog-9abc.js");`,
      ].join("\n"),
      "chunks/shared-5678.js": `export const fmt = (n) => String(n);`,
      "chunks/dialog-9abc.js": `import{boot}from"./app-1234.js";export const payload=${JSON.stringify(bigLazyPayload)};export default boot;`,
    });

    const expectedInitial =
      gzipSize(join(dir, "tinoleaf.js")) +
      gzipSize(join(dir, "chunks/app-1234.js")) +
      gzipSize(join(dir, "chunks/shared-5678.js"));
    const lazyGzip = gzipSize(join(dir, "chunks/dialog-9abc.js"));
    expect(lazyGzip).toBeGreaterThan(2000);

    const result = validateBundleGraph(dir, expectedInitial + 50);
    expect(result.initialFiles).toEqual(["tinoleaf.js", "chunks/app-1234.js", "chunks/shared-5678.js"]);
    expect(result.initialGzip).toBe(expectedInitial);
  });

  it("rejects any chunk that imports ../tinoleaf.js even after a quote-bearing regex literal", () => {
    const staticBad = makeOutDir({
      "tinoleaf.css": "",
      "tinoleaf.js": `import "./chunks/app-1234.js";`,
      "chunks/app-1234.js": `export const x = 1;`,
      "chunks/lazy-bad.js": `import { x } from "../tinoleaf.js"; console.log(x);`,
    });
    expect(() => validateBundleGraph(staticBad)).toThrow(/chunks\/lazy-bad\.js imports \.\.\/tinoleaf\.js/);

    const regexThenDynamicBad = makeOutDir({
      "tinoleaf.css": "",
      "tinoleaf.js": `import "./chunks/app-1234.js";`,
      "chunks/app-1234.js": `export const x = 1;`,
      "chunks/lazy-dyn.js": 'const re=/["\'`]/;export const reload=(s)=>re.test(s)&&import("../tinoleaf.js?v=2");',
    });
    expect(() => validateBundleGraph(regexThenDynamicBad)).toThrow(/chunks\/lazy-dyn\.js imports \.\.\/tinoleaf\.js/);
  });

  it("rejects a monolithic tinoleaf.js that does not delegate to chunks/", () => {
    const monolithic = makeOutDir({
      "tinoleaf.css": "",
      "tinoleaf.js": `console.log("all in entry");`,
    });
    expect(() => validateBundleGraph(monolithic)).toThrow(/statically imports the application chunk under chunks\//);
  });

  it("rejects non-relative or missing imports so copied dist/ and CDN hosting stay valid", () => {
    const rootRelative = makeOutDir({
      "tinoleaf.css": "",
      "tinoleaf.js": `import "/vendor/tinoleaf/chunks/app-1234.js";`,
      "chunks/app-1234.js": `export const x = 1;`,
    });
    expect(() => validateBundleGraph(rootRelative)).toThrow(/non-relative import/);

    const missingChunk = makeOutDir({
      "tinoleaf.css": "",
      "tinoleaf.js": `import "./chunks/app-1234.js";`,
      "chunks/app-1234.js": `export const load = () => import("./missing-9999.js");`,
    });
    expect(() => validateBundleGraph(missingChunk)).toThrow(/missing bundle file "chunks\/missing-9999\.js"/);
  });

  it("fails when the initial static graph exceeds the gzip budget", () => {
    const payload = randomBytes(2048).toString("hex");
    const dir = makeOutDir({
      "tinoleaf.css": "",
      "tinoleaf.js": `import "./chunks/app-1234.js";`,
      "chunks/app-1234.js": `export const data = ${JSON.stringify(payload)};`,
    });
    expect(() => validateBundleGraph(dir, 500)).toThrow(/over the budget of 500/);
  });
});
