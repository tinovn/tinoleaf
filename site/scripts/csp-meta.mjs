// Runs after `next build` on `site/out/`. For every HTML file, hashes every executable inline <script>
// with SHA-256 and inserts `<meta http-equiv="Content-Security-Policy" content="script-src 'self' 'sha256-...' ...">`
// as the very first element inside `<head>`, before any script tag.
import { createHash } from "node:crypto";
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const OUT_DIR = fileURLToPath(new URL("../out", import.meta.url));
const SCRIPT_RE = /<script\b([^>]*)>([\s\S]*?)<\/script>/gi;
const EXISTING_CSP_META_RE = /<meta\s+http-equiv=["']Content-Security-Policy["'][^>]*>/gi;
const HEAD_OPEN_RE = /<head\b[^>]*>/i;

const NON_JS_TYPES = new Set([
  "application/json",
  "application/ld+json",
  "importmap",
  "speculationrules",
  "text/template",
  "text/plain",
]);

function isExecutableInlineScript(attrs) {
  if (/\bsrc\s*=/i.test(attrs)) return false;
  const typeMatch = /\btype\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i.exec(attrs);
  if (!typeMatch) return true;
  const rawType = (typeMatch[1] ?? typeMatch[2] ?? typeMatch[3] ?? "").trim().toLowerCase().split(";")[0]?.trim() ?? "";
  if (!rawType) return true;
  return !NON_JS_TYPES.has(rawType);
}

export function sha256Base64(text) {
  return createHash("sha256").update(text, "utf8").digest("base64");
}

export function collectInlineScriptHashes(html) {
  const seen = new Set();
  const hashes = [];
  for (const match of html.matchAll(SCRIPT_RE)) {
    const attrs = match[1] ?? "";
    const body = match[2] ?? "";
    if (!isExecutableInlineScript(attrs)) continue;
    const hash = `'sha256-${sha256Base64(body)}'`;
    if (!seen.has(hash)) {
      seen.add(hash);
      hashes.push(hash);
    }
  }
  return hashes;
}

function injectCspMeta(html, fileLabel) {
  const cleaned = html.replace(EXISTING_CSP_META_RE, "");
  const headMatch = HEAD_OPEN_RE.exec(cleaned);
  if (!headMatch) {
    throw new Error(`${fileLabel}: missing <head> tag`);
  }
  const hashes = collectInlineScriptHashes(cleaned);
  const policy = hashes.length > 0 ? `script-src 'self' ${hashes.join(" ")}` : "script-src 'self'";
  const metaTag = `<meta http-equiv="Content-Security-Policy" content="${policy}">`;
  const insertAt = headMatch.index + headMatch[0].length;
  return {
    html: cleaned.slice(0, insertAt) + metaTag + cleaned.slice(insertAt),
    hashCount: hashes.length,
  };
}

function walkHtmlFiles(dir) {
  return readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile() && entry.name.endsWith(".html"))
    .map((entry) => join(entry.parentPath, entry.name))
    .sort();
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const htmlFiles = walkHtmlFiles(OUT_DIR);
  if (htmlFiles.length === 0) {
    console.error(`csp-meta: no HTML files found in ${OUT_DIR}`);
    process.exit(1);
  }
  let totalHashes = 0;
  for (const file of htmlFiles) {
    const raw = readFileSync(file, "utf8");
    const { html, hashCount } = injectCspMeta(raw, relative(OUT_DIR, file));
    writeFileSync(file, html, "utf8");
    totalHashes += hashCount;
  }
  console.log(`site/out: injected CSP script-src meta into ${htmlFiles.length} HTML files (${totalHashes} inline script hashes)`);
}
