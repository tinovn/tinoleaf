// Checks the built static Next.js site (site/out) before deployment:
//  - CSP <meta http-equiv="Content-Security-Policy" content="script-src ..."> is the first child of <head>
//    and every executable inline <script> matches a sha256 hash in that meta tag.
//  - No inline on*= event handlers, no javascript: URLs, no data: URLs in CSS/fonts, no old design name.
//  - No route under /rust/ or /go/, no /docs or /vi/docs pages (nginx redirects them).
//  - Every internal link resolves to a real file in site/out (except /rust/admin, /go/admin, /docs, /vi/docs).
//  - Static HTML has correct lang="en"/"vi", visible <h1>, and Rust/Go snippets matching examples/shop and go/examples/shop.
//  - Reports any <style> tags or style= attributes so nginx style-src is verified from real output.
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { collectInlineScriptHashes } from "./csp-meta.mjs";
import { extractGoSnippets, extractSnippets } from "./extract-snippets.mjs";

const OUT_DIR = fileURLToPath(new URL("../out", import.meta.url));
const DOCS_DATA_FILE = fileURLToPath(new URL("../src/content/docs-data.ts", import.meta.url));

const ALLOWED_EXTERNAL_PATHS = new Set(["/rust/admin", "/go/admin", "/docs", "/vi/docs"]);
const REQUIRED_GO_SNIPPETS = [
  "provider-registration",
  "admin-policy",
  "panel",
  "product-policy",
  "product-table",
  "products-test",
];

function readDocSlugs() {
  const src = readFileSync(DOCS_DATA_FILE, "utf8");
  const slugs = new Set();
  for (const m of src.matchAll(/\bslug:\s*"([a-z0-9-]+)"/g)) {
    if (m[1]) slugs.add(m[1]);
  }
  return [...slugs];
}

function isFile(path) {
  try {
    return statSync(path).isFile();
  } catch {
    return false;
  }
}

function resolvesInOut(rawUrl) {
  const path = rawUrl.split(/[?#]/, 1)[0] ?? "";
  if (!path || path === "/") return isFile(join(OUT_DIR, "index.html"));
  if (ALLOWED_EXTERNAL_PATHS.has(path)) return true;
  if (path.endsWith("/")) return false;
  const rel = path.slice(1);
  return isFile(join(OUT_DIR, rel)) || isFile(join(OUT_DIR, `${rel}.html`));
}

function parseTagAttrs(tagText) {
  const attrs = [];
  for (const m of tagText.matchAll(/\s([a-zA-Z_:][a-zA-Z0-9_.:-]*)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g)) {
    attrs.push({
      name: (m[1] ?? "").toLowerCase(),
      value: m[2] ?? m[3] ?? m[4] ?? "",
    });
  }
  return attrs;
}

if (!existsSync(OUT_DIR)) {
  console.error(`check-build: ${OUT_DIR} does not exist (run pnpm -C site build first)`);
  process.exit(1);
}

const files = readdirSync(OUT_DIR, { recursive: true, withFileTypes: true })
  .filter((entry) => entry.isFile())
  .map((entry) => join(entry.parentPath, entry.name))
  .sort();

const problems = [];
let builtHtmlAndJs = "";
let fontFileCount = 0;
let htmlCount = 0;
let styleTagCount = 0;
let styleAttrCount = 0;
const styleExamples = [];

// 1. Disallow /rust/, /go/, /docs, /vi/docs output collisions.
for (const file of files) {
  const rel = relative(OUT_DIR, file);
  if (/^(rust|go)(\/|\.html$)/.test(rel)) {
    problems.push(`site/out/${rel}: conflicts with demo subpath /rust/ or /go/`);
  }
  if (rel === "docs.html" || rel === "docs/index.html" || rel === "vi/docs.html" || rel === "vi/docs/index.html") {
    problems.push(`site/out/${rel}: must not emit /docs or /vi/docs (nginx redirects to first doc)`);
  }
  if (rel.endsWith(".woff2")) fontFileCount++;
}

// 2. Verify required static files exist.
const docSlugs = readDocSlugs();
const requiredFiles = [
  "index.html",
  "vi.html",
  "404.html",
  "vi/404.html",
  "sitemap.xml",
  "robots.txt",
  "theme-init.js",
  "favicon.svg",
  ...docSlugs.flatMap((slug) => [`docs/${slug}.html`, `vi/docs/${slug}.html`]),
];
for (const rel of requiredFiles) {
  if (!isFile(join(OUT_DIR, rel))) {
    problems.push(`site/out/${rel}: missing expected output file`);
  }
}

if (fontFileCount === 0) {
  problems.push("site/out: no self-hosted .woff2 font files found");
}

// 3. Scan HTML, JS, CSS, XML, TXT files.
for (const file of files) {
  if (!/\.(html|js|css|xml|txt)$/.test(file)) continue;
  const rel = relative(OUT_DIR, file);
  const text = readFileSync(file, "utf8");

  if (file.endsWith(".js") || file.endsWith(".html")) {
    builtHtmlAndJs += `\n${text}`;
  }
  if (/canopy/i.test(text)) {
    problems.push(`site/out/${rel}: mentions Canopy`);
  }

  if (file.endsWith(".css")) {
    if (/url\(\s*["']?data:/i.test(text)) {
      problems.push(`site/out/${rel}: contains data: URL in CSS`);
    }
    if (/@font-face[\s\S]*?https?:\/\//i.test(text)) {
      problems.push(`site/out/${rel}: loads font from external URL`);
    }
  }

  if (!file.endsWith(".html")) continue;
  htmlCount++;

  // Language attribute on <html>.
  const expectedLang = rel === "vi.html" || rel.startsWith("vi/") ? "vi" : "en";
  const htmlTag = /<html\b[^>]*>/i.exec(text)?.[0] ?? "";
  if (!new RegExp(`\\blang=["']${expectedLang}["']`, "i").test(htmlTag)) {
    problems.push(`site/out/${rel}: expected <html lang="${expectedLang}">, got ${htmlTag || "(missing)"}`);
  }

  // Visible <h1> present in static HTML (no JS).
  if (!/<h1\b[^>]*>[\s\S]*?<\/h1>/i.test(text)) {
    problems.push(`site/out/${rel}: missing static <h1>`);
  }

  // CSP <meta> must be first child of <head> and precede every <script>.
  const headFirstMeta = /<head\b[^>]*><meta\s+http-equiv="Content-Security-Policy"\s+content="([^"]+)">/i.exec(text);
  if (!headFirstMeta) {
    problems.push(`site/out/${rel}: missing CSP <meta> as first element inside <head>`);
  } else {
    const policy = headFirstMeta[1] ?? "";
    const metaPos = headFirstMeta.index + headFirstMeta[0].indexOf("<meta");
    const firstScriptPos = text.search(/<script\b/i);
    if (firstScriptPos !== -1 && firstScriptPos < metaPos) {
      problems.push(`site/out/${rel}: <script> appears before CSP <meta>`);
    }
    if (policy.includes(";") || !policy.startsWith("script-src 'self'")) {
      problems.push(`site/out/${rel}: CSP <meta> must only set script-src 'self' ..., got "${policy}"`);
    }
    const allowedHashes = new Set(policy.match(/'sha256-[A-Za-z0-9+/=]+'/g) ?? []);
    const actualHashes = collectInlineScriptHashes(text);
    for (const hash of actualHashes) {
      if (!allowedHashes.has(hash)) {
        problems.push(`site/out/${rel}: inline <script> hash ${hash} missing from CSP <meta>`);
      }
    }
  }

  // Inspect real HTML tags (outside <script> bodies) for inline handlers, javascript: URLs, internal links, and styles.
  const withoutScripts = text.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, "");
  for (const m of withoutScripts.matchAll(/<style\b[^>]*>[\s\S]*?<\/style>/gi)) {
    styleTagCount++;
    if (styleExamples.length < 5) {
      styleExamples.push(`${rel}: ${m[0].slice(0, 160)}`);
    }
  }

  // Check <script src="..."> links too.
  for (const m of text.matchAll(/<script\b([^>]*)>/gi)) {
    const attrs = parseTagAttrs(m[1] ?? "");
    for (const attr of attrs) {
      if (attr.name === "src" && attr.value.startsWith("/") && !attr.value.startsWith("//")) {
        if (!resolvesInOut(attr.value)) {
          problems.push(`site/out/${rel}: broken script src "${attr.value}"`);
        }
      }
    }
  }

  for (const m of withoutScripts.matchAll(/<([a-zA-Z][a-zA-Z0-9:-]*)\b([^>]*)>/g)) {
    const tag = (m[1] ?? "").toLowerCase();
    const attrText = m[2] ?? "";
    const attrs = parseTagAttrs(attrText);
    for (const attr of attrs) {
      if (/^on[a-z]+$/.test(attr.name)) {
        problems.push(`site/out/${rel}: inline event attribute ${attr.name}= on <${tag}>`);
      }
      if (/^\s*javascript:/i.test(attr.value)) {
        problems.push(`site/out/${rel}: javascript: URL in ${attr.name}= on <${tag}>`);
      }
      if (attr.name === "style") {
        styleAttrCount++;
        if (styleExamples.length < 5) {
          styleExamples.push(`${rel}: <${tag} ... style="${attr.value}">`);
        }
      }
      if (
        (tag === "a" && attr.name === "href") ||
        (tag === "img" && attr.name === "src") ||
        (tag === "link" && attr.name === "href")
      ) {
        const val = attr.value.trim();
        if (val.startsWith("/") && !val.startsWith("//") && !resolvesInOut(val)) {
          problems.push(`site/out/${rel}: broken internal link "${val}" on <${tag}>`);
        }
      }
    }
  }
}

// 4. Verify robots.txt and sitemap.xml.
if (isFile(join(OUT_DIR, "robots.txt"))) {
  const robots = readFileSync(join(OUT_DIR, "robots.txt"), "utf8");
  if (!robots.includes("Sitemap: https://tinoleaf.tino.page/sitemap.xml")) {
    problems.push("site/out/robots.txt: missing Sitemap line");
  }
  if (!robots.includes("Disallow: /rust/") || !robots.includes("Disallow: /go/")) {
    problems.push("site/out/robots.txt: missing Disallow for /rust/ or /go/");
  }
}
if (isFile(join(OUT_DIR, "sitemap.xml"))) {
  const sitemap = readFileSync(join(OUT_DIR, "sitemap.xml"), "utf8");
  const expectedUrls = [
    "https://tinoleaf.tino.page/",
    "https://tinoleaf.tino.page/vi",
    ...docSlugs.flatMap((slug) => [
      `https://tinoleaf.tino.page/docs/${slug}`,
      `https://tinoleaf.tino.page/vi/docs/${slug}`,
    ]),
  ];
  for (const url of expectedUrls) {
    if (!sitemap.includes(`<loc>${url}</loc>`)) {
      problems.push(`site/out/sitemap.xml: missing <loc>${url}</loc>`);
    }
  }
  if (!sitemap.includes('hreflang="x-default"')) {
    problems.push('site/out/sitemap.xml: missing hreflang="x-default"');
  }
}

// 5. Verify Rust and Go snippets match examples/shop and go/examples/shop.
const rustSnippets = extractSnippets();
const goSnippets = extractGoSnippets();
for (const [id, entry] of Object.entries(rustSnippets)) {
  if (!goSnippets[id] || !goSnippets[id].code.trim()) {
    problems.push(`go/examples/shop: missing or empty "// docs:start ${id}"`);
  }
  const rustProbe = entry.code
    .split("\n")
    .map((line) => line.trim())
    .find((line) => line && !line.startsWith("//") && !/[\\'"`<>&]/.test(line));
  if (rustProbe && !builtHtmlAndJs.includes(rustProbe)) {
    problems.push(`site/out: missing Rust snippet "${id}" content ("${rustProbe}")`);
  }
}
if (!builtHtmlAndJs.includes("go/examples/shop/")) {
  problems.push('site/out: missing "go/examples/shop/" snippet prefix');
}
for (const id of REQUIRED_GO_SNIPPETS) {
  const entry = goSnippets[id];
  if (!entry || !entry.code.trim()) continue;
  const probe = entry.code
    .split("\n")
    .map((line) => line.trim())
    .find((line) => line && !line.startsWith("//") && !/[\\'"`<>&]/.test(line));
  if (!builtHtmlAndJs.includes(entry.file)) {
    problems.push(`site/out: missing Go snippet file "${entry.file}" (for "${id}")`);
  }
  if (probe && !builtHtmlAndJs.includes(probe)) {
    problems.push(`site/out: missing Go snippet "${id}" content ("${probe}")`);
  }
}

if (problems.length) {
  console.error(problems.join("\n"));
  process.exit(1);
}

console.log(
  `site/out: ${files.length} files (${htmlCount} HTML, ${fontFileCount} woff2 fonts), CSP meta + hashes verified, no on*= / javascript: / data: / old name, links OK, ${Object.keys(rustSnippets).length} Rust + ${REQUIRED_GO_SNIPPETS.length} Go snippets verified`,
);
console.log(
  `style audit: ${styleTagCount} <style> tags, ${styleAttrCount} style= attributes` +
    (styleExamples.length ? `\n  examples:\n  - ${styleExamples.join("\n  - ")}` : ""),
);
