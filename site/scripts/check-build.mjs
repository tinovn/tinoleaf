// Checks the built site (site/dist) before it may be served under a `'self'`-only CSP: no inline <script> or
// <style> in the HTML, no data: URL in the CSS (fonts are files), no name of the design it came from, and Go
// samples from go/examples/shop are present in the built bundle.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { extractGoSnippets, extractSnippets } from "./extract-snippets.mjs";

const DIST = fileURLToPath(new URL("../dist", import.meta.url));
const REQUIRED_GO_SNIPPETS = [
  "provider-registration",
  "admin-policy",
  "panel",
  "product-policy",
  "product-table",
  "products-test",
];

const files = readdirSync(DIST, { recursive: true, withFileTypes: true })
  .filter((entry) => entry.isFile())
  .map((entry) => join(entry.parentPath, entry.name));
const problems = [];
let builtJs = "";

for (const file of files) {
  if (!/\.(html|js|css)$/.test(file)) continue;
  const text = readFileSync(file, "utf8");
  if (file.endsWith(".js")) builtJs += `\n${text}`;
  if (/canopy/i.test(text)) problems.push(`${file}: mentions Canopy`);
  if (file.endsWith(".html")) {
    for (const [tag] of text.matchAll(/<script\b[^>]*>/g)) {
      if (!/\bsrc=/.test(tag)) problems.push(`${file}: inline ${tag}`);
    }
    if (/<style\b/.test(text)) problems.push(`${file}: inline <style>`);
  }
  if (file.endsWith(".css") && /url\(\s*["']?data:/.test(text)) problems.push(`${file}: data: URL`);
}

const rustSnippets = extractSnippets();
const goSnippets = extractGoSnippets();
for (const id of Object.keys(rustSnippets)) {
  if (!goSnippets[id] || !goSnippets[id].code.trim()) {
    problems.push(`go/examples/shop: missing or empty "// docs:start ${id}"`);
  }
}
if (!builtJs.includes("go/examples/shop/")) {
  problems.push(`site/dist: missing "go/examples/shop/" snippet prefix`);
}
for (const id of REQUIRED_GO_SNIPPETS) {
  const entry = goSnippets[id];
  if (!entry || !entry.code.trim()) continue;
  const probe = entry.code
    .split("\n")
    .map((line) => line.trim())
    .find((line) => line && !line.startsWith("//") && !/[\\'"`]/.test(line));
  if (!builtJs.includes(entry.file)) {
    problems.push(`site/dist: missing Go snippet file "${entry.file}" (for "${id}")`);
  }
  if (probe && !builtJs.includes(probe)) {
    problems.push(`site/dist: missing Go snippet "${id}" content ("${probe}")`);
  }
}

if (problems.length) {
  console.error(problems.join("\n"));
  process.exit(1);
}
console.log(
  `site/dist: ${files.length} files, no inline script or style, no data: URL, no old name, ${REQUIRED_GO_SNIPPETS.length} Go snippets verified`,
);
