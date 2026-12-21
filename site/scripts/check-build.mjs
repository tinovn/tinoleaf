// Checks the built static Next.js site (site/out) and Markdown source code blocks before deployment:
//  1. No /rust/, /go/, /php/, /docs, or /vi/docs output collisions, and no /php/admin live-demo link.
//  2. Every Markdown doc in site/content/docs/{rust|go|php}/{en|vi} has symmetric en/vi slugs, exported .html + .md,
//     entries in /llms.txt, /docs/search/{lang}-{edition}.json, and /sitemap.xml.
//  3. CSP <meta http-equiv="Content-Security-Policy" content="script-src ..."> is first in <head> with valid SHA-256
//     hashes, 0 <style> tags, no inline on*=, no javascript:, no data: in CSS, no Canopy, no GOPRIVATE.
//  4. Every non-extracted Rust/Go/PHP code block in Markdown carries `check="..."` and every listed symbol + auto-detected
//     Tinoleaf API identifier exists in `crates/`, `go/`, or `php/src/`, and CLI commands match real commands.
//  5. All extracted Rust and Go snippets from examples/shop and go/examples/shop appear in built output.
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { collectInlineScriptHashes } from "./csp-meta.mjs";
import { extractGoSnippets, extractPhpSnippets, extractSnippets } from "./extract-snippets.mjs";

const OUT_DIR = fileURLToPath(new URL("../out", import.meta.url));
const CONTENT_DIR = fileURLToPath(new URL("../content/docs", import.meta.url));
const CRATES_DIR = fileURLToPath(new URL("../../crates", import.meta.url));
const GO_DIR = fileURLToPath(new URL("../../go", import.meta.url));
const PHP_SRC_DIR = fileURLToPath(new URL("../../php/src", import.meta.url));
const PHP_CONSOLE_DIR = fileURLToPath(new URL("../../php/src/Console", import.meta.url));
const RUST_SHOP_CONSOLE = fileURLToPath(new URL("../../examples/shop/src/console", import.meta.url));
const GO_SHOP_COMMANDS = fileURLToPath(new URL("../../go/examples/shop/commands", import.meta.url));
const EDITIONS = ["rust", "go", "php"];

const ALLOWED_EXTERNAL_PATHS = new Set(["/rust/admin", "/go/admin", "/docs", "/vi/docs"]);
const FRAMEWORK_COMMANDS = new Set([
  "migrate",
  "migrate:fresh",
  "migrate:status",
  "migrate:rollback",
  "db:seed",
  "key:generate",
  "serve",
]);
const LARAVEL_ARTISAN_COMMANDS = new Set([
  ...FRAMEWORK_COMMANDS,
  "cache:clear",
  "config:cache",
  "config:clear",
  "event:cache",
  "optimize",
  "optimize:clear",
  "queue:work",
  "route:cache",
  "route:list",
  "schedule:run",
  "storage:link",
  "test",
  "tinker",
  "vendor:publish",
  "view:cache",
  "view:clear",
]);

// Tạm cho qua các thư mục trang của worker B (php-p09b-site-trang) khi chưa gộp vào nhánh;
// chỉ kích hoạt khi thư mục tương ứng chưa tồn tại dưới site/content/docs/php/en/. Gỡ khi php-p09b-site-trang gộp.
const PHP_PENDING_SECTIONS = new Set(["forms", "tables", "infolists", "actions", "widgets"]);

// Tạm cho qua các lớp/phương thức PHP của Tinoleaf chưa có trên main (Panel/Resource/Forms/Auth/Migrations);
// gỡ khi P8b gộp.
const PHP_PENDING_SYMBOLS = new Set([
  // Core, Panel, Profile, LoginHero, ContextPicker, Auth, Migrations (P4/P6/P7/P8b)
  "Tinoleaf",
  "Panel",
  "PanelProvider",
  "Resource",
  "Profile",
  "LoginHero",
  "ContextPicker",
  "RequestContext",
  "TotpSecretCipher",
  "TotpResult",
  "TinoleafMigrations",
  "useTotpCipher",
  "verifyTotp",
  "check",
  "access",
  "loginGuard",
  "demoLogin",
  "brand",
  "logo",
  "brandColor",
  "chromeColor",
  "loginScene",
  "loginHero",
  "assetPrefix",
  "authGuard",
  "locale",
  "timezone",
  "staffArea",
  "environmentLabel",
  "compactTopbar",
  "contextPicker",
  "userRoles",
  "profile",
  "passwordMinLength",
  "twoFactor",
  "sessions",
  "databaseNotifications",
  "notificationsPollSeconds",
  "globalSearchPlaceholder",
  "navigationGroup",
  "cluster",
  "clusterSection",
  "resource",
  "resources",
  "widget",
  "widgets",
  "query",
  "rules",
  "createRules",
  "updateRules",
  "mutateFormDataBeforeCreate",
  "mutateFormDataBeforeSave",
  "createRecord",
  "updateRecord",
  "deleteRecord",
  "headerActions",
  "relations",
  "navigationBadge",
  "globallySearchableColumns",
  "globalSearchSubtitle",
  "softDeleteColumn",
  "createNotificationsTable",
  "dropNotificationsTable",
  "createTwoFactorTable",
  "dropTwoFactorTable",
  // Forms builders (chưa có php/src/Forms trên main; gỡ khi P8b gộp)
  "Form",
  "Tab",
  "Section",
  "Fieldset",
  "Condition",
  "OptionsContext",
  "Field",
  "FieldContract",
  "TextInput",
  "Textarea",
  "Select",
  "Toggle",
  "NumberInput",
  "MoneyInput",
  "DatePicker",
  "DateTimePicker",
  "MultiSelect",
  "CheckboxList",
  "Radio",
  "TagsInput",
  "FileUpload",
  "JsonInput",
  "Repeater",
  "belongsToMany",
  "optionsUsing",
  "dependsOn",
  "disabledWhen",
  "visibleWhen",
  "columnSpan",
  "columnSpanFull",
  "bulkToggleable",
  "optionWithDescription",
  "acceptedTypes",
  "maxFiles",
  "maxKb",
  "itemKey",
  "itemLabel",
  "lockField",
  "addLabel",
  "collapsible",
  "cloneable",
  "minItems",
  "maxItems",
  "maxTagLength",
  "suggestions",
  "cards",
  "aside",
  "notIn",
  "filled",
  "blank",
  "neq",
  // Laravel Policy / Model / Feature test helpers dùng trong ví dụ PHP thuần
  "SoftDeletes",
  "Gate",
  "Rule",
  "Builder",
  "Model",
  "Authenticatable",
  "Response",
  "actingAs",
  "getJson",
  "postJson",
  "patchJson",
  "deleteJson",
  "assertOk",
  "assertCreated",
  "assertForbidden",
  "assertNotFound",
  "assertUnprocessable",
  "assertUnauthorized",
  "assertNoContent",
  "assertJsonPath",
  "assertJsonValidationErrors",
]);

// Tạm cho qua lệnh Artisan của Tinoleaf chưa có trên main; gỡ khi P8b gộp.
const PHP_PENDING_ARTISAN_COMMANDS = new Set([
  "tinoleaf:install",
  "make:tinoleaf-resource",
  "make:tinoleaf-user",
  "tinoleaf:check",
  "tinoleaf:reset-2fa",
  "tinoleaf:prune-uploads",
]);

function isFile(path) {
  try {
    return statSync(path).isFile();
  } catch {
    return false;
  }
}

function walkFiles(dir, ext) {
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { withFileTypes: true })
    .sort((a, b) => a.name.localeCompare(b.name))
    .flatMap((entry) => {
      const full = join(dir, entry.name);
      if (entry.isDirectory()) {
        if (["target", "node_modules", "dist", ".next", "out", "storage"].includes(entry.name)) return [];
        return walkFiles(full, ext);
      }
      return !ext || entry.name.endsWith(ext) ? [full] : [];
    });
}

function relToSlug(rel) {
  const norm = rel.replace(/\\/g, "/");
  if (norm === "index.md") return "";
  const noExt = norm.replace(/\.md$/, "");
  const parts = noExt.split("/");
  if (parts.length === 2 && parts[1] === "index") return parts[0];
  return noExt;
}

function docUrl(slug, lang, edition) {
  const prefix = lang === "vi" ? "/vi" : "";
  return slug ? `${prefix}/docs/${edition}/0.x/${slug}` : `${prefix}/docs/${edition}/0.x`;
}

function isPendingPhpDocPath(path) {
  const m = /^(?:\/vi)?\/docs\/php\/0\.x\/([a-z-]+)(?:\/.*)?$/.exec(path);
  if (!m) return false;
  const section = m[1];
  return PHP_PENDING_SECTIONS.has(section) && !existsSync(join(CONTENT_DIR, "php", "en", section));
}

function resolvesInOut(rawUrl) {
  const path = rawUrl.split(/[?#]/, 1)[0] ?? "";
  if (!path || path === "/") return isFile(join(OUT_DIR, "index.html"));
  if (ALLOWED_EXTERNAL_PATHS.has(path)) return true;
  if (isPendingPhpDocPath(path)) return true;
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

function collectIdentifiers(dir, ext) {
  const tokens = new Set();
  for (const file of walkFiles(dir, ext)) {
    const text = readFileSync(file, "utf8");
    for (const m of text.matchAll(/\b[A-Za-z_][A-Za-z0-9_]*\b/g)) {
      tokens.add(m[0]);
    }
  }
  return tokens;
}

function collectConsoleCommands() {
  const rustCmds = new Set(FRAMEWORK_COMMANDS);
  const goCmds = new Set(FRAMEWORK_COMMANDS);
  const phpCmds = new Set([...LARAVEL_ARTISAN_COMMANDS, ...PHP_PENDING_ARTISAN_COMMANDS]);
  for (const file of [...walkFiles(CRATES_DIR, ".rs"), ...walkFiles(RUST_SHOP_CONSOLE, ".rs")]) {
    const text = readFileSync(file, "utf8");
    for (const m of text.matchAll(/#\[command\("([a-z0-9:_-]+)"\)\]/g)) {
      rustCmds.add(m[1]);
    }
  }
  for (const file of [...walkFiles(GO_DIR, ".go"), ...walkFiles(GO_SHOP_COMMANDS, ".go")]) {
    const text = readFileSync(file, "utf8");
    for (const m of text.matchAll(/Name\(\)\s+string\s*\{\s*return\s+"([a-z0-9:_-]+)"/g)) {
      goCmds.add(m[1]);
    }
  }
  for (const file of walkFiles(PHP_CONSOLE_DIR, ".php")) {
    const text = readFileSync(file, "utf8");
    for (const m of text.matchAll(/\$signature\s*=\s*['"]([a-z0-9:_-]+)/g)) {
      phpCmds.add(m[1]);
    }
  }
  return { rustCmds, goCmds, phpCmds };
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
let builtHtmlJsMd = "";
let fontFileCount = 0;
let htmlCount = 0;
let mdOutCount = 0;
let styleTagCount = 0;
let styleAttrCount = 0;
const styleExamples = [];

// 1. Disallow /rust/, /go/, /php/, /docs, /vi/docs output collisions.
for (const file of files) {
  const rel = relative(OUT_DIR, file);
  if (/^(rust|go|php)(\/|\.html$)/.test(rel)) {
    problems.push(`site/out/${rel}: conflicts with reserved subpath /rust/, /go/, or /php/`);
  }
  if (rel === "docs.html" || rel === "docs/index.html" || rel === "vi/docs.html" || rel === "vi/docs/index.html") {
    problems.push(`site/out/${rel}: must not emit /docs or /vi/docs (nginx redirects to Rust 0.x intro)`);
  }
  if (rel.endsWith(".woff2")) fontFileCount++;
  if (rel.endsWith(".md")) mdOutCount++;
}

// 2. Discover Markdown docs and verify en/vi symmetry + output files.
const slugsByEdition = { rust: [], go: [], php: [] };
for (const edition of EDITIONS) {
  const enDir = join(CONTENT_DIR, edition, "en");
  const viDir = join(CONTENT_DIR, edition, "vi");
  const enSlugs = walkFiles(enDir, ".md").map((f) => relToSlug(relative(enDir, f))).sort();
  const viSlugs = walkFiles(viDir, ".md").map((f) => relToSlug(relative(viDir, f))).sort();
  if (enSlugs.join(",") !== viSlugs.join(",")) {
    problems.push(`content/docs/${edition}: English slugs [${enSlugs.join(", ")}] != Vietnamese slugs [${viSlugs.join(", ")}]`);
  }
  slugsByEdition[edition] = enSlugs;
}

// Verify every PHP slug exists in Go (full 95-page parity check enabled once php-p09b-site-trang merges).
const goSlugSet = new Set(slugsByEdition.go);
for (const slug of slugsByEdition.php) {
  if (!goSlugSet.has(slug)) {
    problems.push(`content/docs/php: slug "${slug}" does not exist in content/docs/go`);
  }
}

const requiredFiles = [
  "index.html",
  "vi.html",
  "404.html",
  "vi/404.html",
  "sitemap.xml",
  "robots.txt",
  "llms.txt",
  "theme-init.js",
  "favicon.svg",
  "docs/search/en-rust.json",
  "docs/search/en-go.json",
  "docs/search/en-php.json",
  "docs/search/vi-rust.json",
  "docs/search/vi-go.json",
  "docs/search/vi-php.json",
];

for (const edition of EDITIONS) {
  for (const slug of slugsByEdition[edition]) {
    for (const lang of ["en", "vi"]) {
      const urlRel = docUrl(slug, lang, edition).slice(1);
      requiredFiles.push(`${urlRel}.html`, `${urlRel}.md`);
    }
  }
}

for (const rel of requiredFiles) {
  if (!isFile(join(OUT_DIR, rel))) {
    problems.push(`site/out/${rel}: missing expected output file`);
  }
}

if (fontFileCount === 0) {
  problems.push("site/out: no self-hosted .woff2 font files found");
}

// 3. Scan HTML, JS, CSS, XML, TXT, MD, JSON files in site/out.
for (const file of files) {
  if (!/\.(html|js|css|xml|txt|md|json)$/.test(file)) continue;
  const rel = relative(OUT_DIR, file);
  const text = readFileSync(file, "utf8");

  if (file.endsWith(".js") || file.endsWith(".html") || file.endsWith(".md")) {
    builtHtmlJsMd += `\n${text}`;
  }
  if (/canopy/i.test(text)) {
    problems.push(`site/out/${rel}: mentions Canopy`);
  }
  if (/GOPRIVATE/.test(text)) {
    problems.push(`site/out/${rel}: still mentions GOPRIVATE (repository is now public)`);
  }
  if (/\/php\/admin\b/.test(text)) {
    problems.push(`site/out/${rel}: must not link to or mention /php/admin (no public PHP live demo)`);
  }

  if (file.endsWith(".md")) {
    if (/\{\{(?:go-|php-)?snippet:/.test(text) || /^:::(?:preview|cards|demo|showcase|gallery)/m.test(text)) {
      problems.push(`site/out/${rel}: contains unexpanded directive or snippet marker`);
    }
    if (!text.startsWith("# ")) {
      problems.push(`site/out/${rel}: exported Markdown must start with "# Title"`);
    }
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

  const expectedLang = rel === "vi.html" || rel.startsWith("vi/") ? "vi" : "en";
  const htmlTag = /<html\b[^>]*>/i.exec(text)?.[0] ?? "";
  if (!new RegExp(`\\blang=["']${expectedLang}["']`, "i").test(htmlTag)) {
    problems.push(`site/out/${rel}: expected <html lang="${expectedLang}">, got ${htmlTag || "(missing)"}`);
  }

  if (!/<h1\b[^>]*>[\s\S]*?<\/h1>/i.test(text)) {
    problems.push(`site/out/${rel}: missing static <h1>`);
  }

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

  const withoutScripts = text.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, "");
  for (const m of withoutScripts.matchAll(/<style\b[^>]*>[\s\S]*?<\/style>/gi)) {
    styleTagCount++;
    problems.push(`site/out/${rel}: contains disallowed inline <style> tag`);
    if (styleExamples.length < 5) {
      styleExamples.push(`${rel}: ${m[0].slice(0, 160)}`);
    }
  }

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

// 4. Verify robots.txt, sitemap.xml, llms.txt, and search indexes.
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
    ...EDITIONS.flatMap((edition) =>
      slugsByEdition[edition].flatMap((slug) => [
        `https://tinoleaf.tino.page${docUrl(slug, "en", edition)}`,
        `https://tinoleaf.tino.page${docUrl(slug, "vi", edition)}`,
      ]),
    ),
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

if (isFile(join(OUT_DIR, "llms.txt"))) {
  const llms = readFileSync(join(OUT_DIR, "llms.txt"), "utf8");
  for (const edition of EDITIONS) {
    for (const slug of slugsByEdition[edition]) {
      const mdUrl = `https://tinoleaf.tino.page${docUrl(slug, "en", edition)}.md`;
      if (!llms.includes(mdUrl)) {
        problems.push(`site/out/llms.txt: missing English ${edition} page ${mdUrl}`);
      }
    }
  }
}

for (const edition of EDITIONS) {
  for (const lang of ["en", "vi"]) {
    const idxFile = join(OUT_DIR, `docs/search/${lang}-${edition}.json`);
    if (isFile(idxFile)) {
      const entries = JSON.parse(readFileSync(idxFile, "utf8"));
      if (!Array.isArray(entries) || entries.length !== slugsByEdition[edition].length) {
        problems.push(
          `site/out/docs/search/${lang}-${edition}.json: expected ${slugsByEdition[edition].length} entries, got ${Array.isArray(entries) ? entries.length : "non-array"}`,
        );
      }
    }
  }
}

// 5. Verify non-extracted Markdown code blocks and CLI commands against crates/, go/, and php/src/.
const rustTokens = collectIdentifiers(CRATES_DIR, ".rs");
const goTokens = collectIdentifiers(GO_DIR, ".go");
const phpTokens = new Set([...collectIdentifiers(PHP_SRC_DIR, ".php"), ...PHP_PENDING_SYMBOLS]);
const { rustCmds, goCmds, phpCmds } = collectConsoleCommands();
let checkedCodeBlocks = 0;
let checkedSymbols = 0;

for (const mdFile of walkFiles(CONTENT_DIR, ".md")) {
  const rel = relative(CONTENT_DIR, mdFile);
  const lines = readFileSync(mdFile, "utf8").split("\n");
  for (let i = 0; i < lines.length; i++) {
    const fence = /^```([a-zA-Z0-9_-]*)(.*)$/.exec(lines[i].trim());
    if (!fence) continue;
    const codeLang = fence[1].toLowerCase();
    const meta = fence[2] ?? "";
    const startLine = i + 1;
    const blockLines = [];
    i++;
    while (i < lines.length && !lines[i].trim().startsWith("```")) {
      blockLines.push(lines[i]);
      i++;
    }
    const blockText = blockLines.join("\n");

    if (codeLang === "rust" || codeLang === "go" || codeLang === "php") {
      checkedCodeBlocks++;
      const checkAttr = /\bcheck="([^"]+)"/.exec(meta)?.[1];
      if (!checkAttr) {
        problems.push(`content/docs/${rel}:${startLine}: non-snippet \`\`\`${codeLang} block must specify check="Symbol1,Symbol2,..."`);
        continue;
      }
      const targetTokens = codeLang === "php" ? phpTokens : codeLang === "rust" ? rustTokens : goTokens;
      const targetDir = codeLang === "php" ? "php/src/" : codeLang === "rust" ? "crates/" : "go/";
      const symbols = new Set(
        checkAttr
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean),
      );
      if (codeLang === "php") {
        // Auto-collect Tinoleaf\* imported classes and Class::make calls.
        for (const m of blockText.matchAll(/\buse\s+Tinoleaf\\(?:[A-Za-z0-9_]+\\)*([A-Za-z_][A-Za-z0-9_]*)\s*;/g)) {
          symbols.add(m[1]);
        }
        for (const m of blockText.matchAll(/\b([A-Z][A-Za-z0-9_]*)::make\b/g)) {
          symbols.add(m[1]);
        }
      } else {
        // Auto-collect Tinoleaf API calls (tinoleaf::X, tinoleaf.X, schema::X, schema.X, X::make).
        for (const m of blockText.matchAll(/\b(?:tinoleaf|schema)(?:::|\.)([A-Za-z_][A-Za-z0-9_]*)/g)) {
          if (m[1] !== "examples" && m[1] !== "prelude") symbols.add(m[1]);
        }
        for (const m of blockText.matchAll(/\b([A-Z][A-Za-z0-9_]*)::make\b/g)) {
          symbols.add(m[1]);
        }
      }
      for (const sym of symbols) {
        checkedSymbols++;
        if (!targetTokens.has(sym)) {
          problems.push(
            `content/docs/${rel}:${startLine}: identifier "${sym}" in \`\`\`${codeLang} block not found in ${targetDir}`,
          );
        }
      }
    } else if (codeLang === "sh" || codeLang === "bash") {
      for (const m of blockText.matchAll(/\bcargo\s+run(?:\s+-p\s+\S+)?\s+--\s+([a-z0-9:_-]+)/g)) {
        if (!rustCmds.has(m[1])) {
          problems.push(`content/docs/${rel}:${startLine}: unknown Rust console command "cargo run -- ${m[1]}"`);
        }
      }
      for (const m of blockText.matchAll(/\bgo\s+run\s+\.\s+([a-z0-9:_-]+)/g)) {
        if (!goCmds.has(m[1])) {
          problems.push(`content/docs/${rel}:${startLine}: unknown Go console command "go run . ${m[1]}"`);
        }
      }
      for (const m of blockText.matchAll(/\bphp\s+artisan\s+([a-z0-9:_-]+)/g)) {
        if (!phpCmds.has(m[1])) {
          problems.push(`content/docs/${rel}:${startLine}: unknown PHP Artisan command "php artisan ${m[1]}"`);
        }
      }
    }
  }
}

// 6. Verify extracted Rust, Go, and PHP (when present) snippets appear in built output.
const rustSnippets = extractSnippets();
const goSnippets = extractGoSnippets();
const phpSnippets = extractPhpSnippets();
for (const [id, entry] of Object.entries(rustSnippets)) {
  if (!goSnippets[id] || !goSnippets[id].code.trim()) {
    problems.push(`go/examples/shop: missing or empty "// docs:start ${id}"`);
  }
  const rustProbe = entry.code
    .split("\n")
    .map((line) => line.trim())
    .find((line) => line && !line.startsWith("//") && !/[\\'"`<>&]/.test(line));
  if (rustProbe && !builtHtmlJsMd.includes(rustProbe)) {
    problems.push(`site/out: missing Rust snippet "${id}" content ("${rustProbe}")`);
  }
}
for (const [id, entry] of Object.entries(goSnippets)) {
  const probe = entry.code
    .split("\n")
    .map((line) => line.trim())
    .find((line) => line && !line.startsWith("//") && !/[\\'"`<>&]/.test(line));
  if (!builtHtmlJsMd.includes(entry.file)) {
    problems.push(`site/out: missing Go snippet file "${entry.file}" (for "${id}")`);
  }
  if (probe && !builtHtmlJsMd.includes(probe)) {
    problems.push(`site/out: missing Go snippet "${id}" content ("${probe}")`);
  }
}
for (const [id, entry] of Object.entries(phpSnippets)) {
  const probe = entry.code
    .split("\n")
    .map((line) => line.trim())
    .find((line) => line && !line.startsWith("//") && !/[\\'"`<>&]/.test(line));
  if (!builtHtmlJsMd.includes(entry.file)) {
    problems.push(`site/out: missing PHP snippet file "${entry.file}" (for "${id}")`);
  }
  if (probe && !builtHtmlJsMd.includes(probe)) {
    problems.push(`site/out: missing PHP snippet "${id}" content ("${probe}")`);
  }
}

if (problems.length) {
  console.error(problems.join("\n"));
  process.exit(1);
}

console.log(
  `site/out: ${files.length} files (${htmlCount} HTML, ${mdOutCount} MD, ${fontFileCount} woff2 fonts), CSP meta + hashes verified, llms.txt + ${EDITIONS.length * 2} search indexes OK, ${Object.keys(rustSnippets).length} Rust + ${Object.keys(goSnippets).length} Go + ${Object.keys(phpSnippets).length} PHP snippets + ${checkedCodeBlocks} inline blocks (${checkedSymbols} API symbols) verified`,
);
console.log(
  `style audit: ${styleTagCount} <style> tags, ${styleAttrCount} style= attributes` +
    (styleExamples.length ? `\n  examples:\n  - ${styleExamples.join("\n  - ")}` : ""),
);
