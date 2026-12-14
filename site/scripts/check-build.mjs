// Checks the built site (site/dist) before it may be served under a `'self'`-only CSP: no inline <script> or
// <style> in the HTML, no data: URL in the CSS (fonts are files), and no name of the design it came from.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const DIST = fileURLToPath(new URL("../dist", import.meta.url));
const files = readdirSync(DIST, { recursive: true, withFileTypes: true })
  .filter((entry) => entry.isFile())
  .map((entry) => join(entry.parentPath, entry.name));
const problems = [];

for (const file of files) {
  if (!/\.(html|js|css)$/.test(file)) continue;
  const text = readFileSync(file, "utf8");
  if (/canopy/i.test(text)) problems.push(`${file}: mentions Canopy`);
  if (file.endsWith(".html")) {
    for (const [tag] of text.matchAll(/<script\b[^>]*>/g)) {
      if (!/\bsrc=/.test(tag)) problems.push(`${file}: inline ${tag}`);
    }
    if (/<style\b/.test(text)) problems.push(`${file}: inline <style>`);
  }
  if (file.endsWith(".css") && /url\(\s*["']?data:/.test(text)) problems.push(`${file}: data: URL`);
}

if (problems.length) {
  console.error(problems.join("\n"));
  process.exit(1);
}
console.log(`site/dist: ${files.length} files, no inline script or style, no data: URL, no old name`);
