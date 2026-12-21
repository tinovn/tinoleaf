// Emits resolved `.md` companion files into `site/out/` alongside every exported Docs HTML page
// (e.g. `/docs/rust/0.x.md`, `/docs/rust/0.x/resources.md`, `/vi/docs/rust/0.x/resources.md`).
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { extractAllSnippets } from "./extract-snippets.mjs";

const CONTENT_DIR = fileURLToPath(new URL("../content/docs", import.meta.url));
const OUT_DIR = fileURLToPath(new URL("../out", import.meta.url));
const CATALOG = JSON.parse(
  readFileSync(fileURLToPath(new URL("../src/content/component-catalog.json", import.meta.url)), "utf8"),
);

function walkMd(dir) {
  return readdirSync(dir, { withFileTypes: true })
    .sort((a, b) => a.name.localeCompare(b.name))
    .flatMap((entry) => {
      const full = join(dir, entry.name);
      if (entry.isDirectory()) return walkMd(full);
      return entry.isFile() && entry.name.endsWith(".md") ? [full] : [];
    });
}

function stripQuotes(s) {
  const t = s.trim();
  if ((t.startsWith('"') && t.endsWith('"')) || (t.startsWith("'") && t.endsWith("'"))) return t.slice(1, -1);
  return t;
}

function parseMeta(source, label) {
  const norm = source.replace(/\r\n/g, "\n");
  const end = norm.indexOf("\n---\n", 4);
  if (!norm.startsWith("---\n") || end === -1) throw new Error(`${label}: invalid frontmatter`);
  const meta = new Map();
  for (const line of norm.slice(4, end).split("\n")) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const idx = trimmed.indexOf(":");
    if (idx !== -1) meta.set(trimmed.slice(0, idx).trim(), stripQuotes(trimmed.slice(idx + 1)));
  }
  return {
    title: meta.get("title") ?? "",
    description: meta.get("description") ?? "",
    body: norm.slice(end + 5),
  };
}

function docUrl(slug, lang, edition) {
  const prefix = lang === "vi" ? "/vi" : "";
  return slug ? `${prefix}/docs/${edition}/0.x/${slug}` : `${prefix}/docs/${edition}/0.x`;
}

function relToSlug(rel) {
  const norm = rel.replace(/\\/g, "/");
  if (norm === "index.md") return "";
  const noExt = norm.replace(/\.md$/, "");
  const parts = noExt.split("/");
  if (parts.length === 2 && parts[1] === "index") return parts[0];
  return noExt;
}

export function renderCleanMarkdownFile(rawSource, label, edition, lang, snippets) {
  const { title, description, body } = parseMeta(rawSource, label);
  const lines = body.split("\n");
  const out = [`# ${title}`, "", description, ""];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();

    const rustMatch = /^\{\{snippet:([a-z0-9-]+)\}\}$/.exec(trimmed);
    if (rustMatch) {
      const entry = snippets[rustMatch[1]];
      if (!entry) throw new Error(`${label}: missing snippet "${rustMatch[1]}"`);
      out.push("```rust", `// examples/shop/${entry.file}`, entry.code, "```");
      i++;
      continue;
    }

    const goMatch = /^\{\{go-snippet:([a-z0-9-]+)\}\}$/.exec(trimmed);
    if (goMatch) {
      const entry = snippets[`go:${goMatch[1]}`];
      if (!entry) throw new Error(`${label}: missing Go snippet "${goMatch[1]}"`);
      out.push("```go", `// go/examples/shop/${entry.file}`, entry.code, "```");
      i++;
      continue;
    }

    const phpMatch = /^\{\{php-snippet:([a-z0-9-]+)\}\}$/.exec(trimmed);
    if (phpMatch) {
      const entry = snippets[`php:${phpMatch[1]}`];
      if (!entry) throw new Error(`${label}: missing PHP snippet "${phpMatch[1]}"`);
      out.push("```php", `// php/examples/shop/${entry.file}`, entry.code, "```");
      i++;
      continue;
    }

    const fence = /^```([a-zA-Z0-9_-]*)(.*)$/.exec(trimmed);
    if (fence) {
      const codeLang = fence[1] || "txt";
      const fileAttr = /\bfile="([^"]+)"/.exec(fence[2] ?? "")?.[1];
      out.push(`\`\`\`${codeLang}`);
      if (fileAttr) {
        const cmt = codeLang === "sh" || codeLang === "toml" || codeLang === "env" ? "#" : "//";
        out.push(`${cmt} ${fileAttr}`);
      }
      i++;
      while (i < lines.length && !lines[i].trim().startsWith("```")) {
        out.push(lines[i]);
        i++;
      }
      out.push("```");
      if (i < lines.length) i++;
      continue;
    }

    if (/^:::(?:preview|showcase)\s+/.test(trimmed)) {
      i++;
      continue;
    }

    const galleryMatch = /^:::gallery\s+([a-z]+)$/.exec(trimmed);
    if (galleryMatch) {
      const scope = galleryMatch[1];
      const groupKeys = CATALOG.scopeGroups[scope];
      if (!groupKeys) throw new Error(`${label}: unknown :::gallery scope "${scope}"`);
      for (const grpKey of groupKeys) {
        out.push("", `### ${CATALOG.groupLabels[grpKey][lang]}`, "");
        for (const item of CATALOG.items.filter((it) => it.group === grpKey)) {
          const name = edition === "php" ? item.phpName : edition === "go" ? item.goName : item.rustName;
          out.push(`- [\`${name}\` — ${item.title[lang]}](${docUrl(item.slug, lang, edition)}): ${item.summary[lang]}`);
        }
      }
      i++;
      continue;
    }

    if (trimmed === ":::demo") {
      out.push(
        lang === "vi"
          ? "- Demo trực tuyến: `/rust/admin` (Laravel for Rust) và `/go/admin` (Laravel Go) — tài khoản `admin@example.com`, mật khẩu `tinoleaf-demo-2026`. Cả ba bản Rust, Go và PHP dùng chung một hợp đồng `schema/v1` và bộ hiển thị React; chạy Shop PHP tại máy bằng `cd php/examples/shop && php artisan serve`."
          : "- Live demos: `/rust/admin` (Laravel for Rust) and `/go/admin` (Laravel Go) — account `admin@example.com`, password `tinoleaf-demo-2026`. Rust, Go, and PHP emit the same `schema/v1` contract and share the React renderer; run the PHP Shop app locally with `cd php/examples/shop && php artisan serve`.",
      );
      i++;
      continue;
    }

    if (trimmed === ":::cards") {
      i++;
      while (i < lines.length && lines[i].trim() !== ":::") {
        const item = lines[i].trim();
        if (item.startsWith("- ")) {
          const parts = item.slice(2).split("|").map((p) => p.trim());
          if (parts.length >= 3) {
            out.push(`- [${parts[1]}](${docUrl(parts[0], lang, edition)}): ${parts.slice(2).join(" | ")}`);
          }
        }
        i++;
      }
      if (i < lines.length) i++;
      continue;
    }

    const heading = /^(#{2,3})\s+(.+?)(?:\s+\{#[a-z0-9-]+\})?\s*$/.exec(trimmed);
    if (heading) {
      out.push(`${heading[1]} ${heading[2].trim()}`);
      i++;
      continue;
    }

    const alert = /^>\s*\[!(NOTE|INFO|WARNING)\]\s*$/i.exec(trimmed);
    if (alert) {
      const isWarn = alert[1].toUpperCase() === "WARNING";
      const tag = isWarn ? (lang === "vi" ? "**Lưu ý:**" : "**Warning:**") : lang === "vi" ? "**Ghi chú:**" : "**Note:**";
      const parts = [];
      i++;
      while (i < lines.length && lines[i].trim().startsWith(">")) {
        const t = lines[i].trim().replace(/^>\s?/, "").trim();
        if (t) parts.push(t);
        i++;
      }
      out.push(`> ${tag} ${parts.join(" ")}`);
      continue;
    }

    out.push(line);
    i++;
  }

  return `${out.join("\n").replace(/\n{3,}/g, "\n\n").trim()}\n`;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  if (!existsSync(OUT_DIR)) {
    console.error(`emit-docs-md: ${OUT_DIR} does not exist`);
    process.exit(1);
  }
  const snippets = extractAllSnippets();
  let count = 0;
  for (const edition of ["rust", "go", "php"]) {
    for (const lang of ["en", "vi"]) {
      const dir = join(CONTENT_DIR, edition, lang);
      for (const file of walkMd(dir)) {
        const rel = relative(dir, file);
        const slug = relToSlug(rel);
        const urlPath = docUrl(slug, lang, edition).slice(1);
        const outPath = join(OUT_DIR, `${urlPath}.md`);
        mkdirSync(dirname(outPath), { recursive: true });
        const cleanMd = renderCleanMarkdownFile(readFileSync(file, "utf8"), `${edition}/${lang}/${rel}`, edition, lang, snippets);
        writeFileSync(outPath, cleanMd, "utf8");
        count++;
      }
    }
  }
  console.log(`site/out: emitted ${count} companion .md documentation files`);
}
