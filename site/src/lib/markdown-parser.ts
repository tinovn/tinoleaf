// Deterministic build-time Markdown parser and clean `.md` exporter for Tinoleaf documentation.
// Runs only in Server Components and Node build scripts so zero Markdown parser ships to browser JS.
import {
  COMPONENT_CATALOG,
  COMPONENT_GROUP_LABELS,
  componentDisplayName,
  getGalleryGroups,
} from "../content/component-catalog";
import { SNIPPETS } from "../content/snippets.gen";
import type { Lang } from "../i18n";
import { highlightLines } from "./code-highlight";
import type {
  DocBlockData,
  DocCardLink,
  DocEdition,
  DocGalleryScope,
  DocHeading,
  DocPreviewKind,
  DocShowcaseKind,
} from "./docs-types";
import { docPath } from "./routes";
import { foldVietnamese } from "./vietnamese-fold";

export interface DocFrontmatter {
  title: string;
  navTitle: string;
  sectionTitle: string | null;
  groupTitle: string | null;
  description: string;
  order: number;
}

export interface ParsedMarkdownDoc {
  frontmatter: DocFrontmatter;
  headings: DocHeading[];
  blocks: DocBlockData[];
  firstParagraph: string;
  exportedMarkdown: string;
}

const PREVIEW_KINDS = new Set<DocPreviewKind>(["table", "form", "stats", "modal", "toast"]);
const SHOWCASE_KINDS = new Set<DocShowcaseKind>([
  ...COMPONENT_CATALOG.map((item) => item.id),
  "field-repeater",
  "table-reorderable",
  "table-inline-edit",
  "table-shortcuts",
  "table-summaries",
  "widget-period",
]);
const GALLERY_SCOPES = new Set<DocGalleryScope>([
  "all",
  "forms",
  "tables",
  "infolists",
  "actions",
  "widgets",
  "relations",
  "pages",
]);

function stripQuotes(raw: string): string {
  const trimmed = raw.trim();
  if ((trimmed.startsWith('"') && trimmed.endsWith('"')) || (trimmed.startsWith("'") && trimmed.endsWith("'"))) {
    return trimmed.slice(1, -1);
  }
  return trimmed;
}

export function parseFrontmatter(source: string, fileLabel: string): { frontmatter: DocFrontmatter; body: string } {
  const normalized = source.replace(/\r\n/g, "\n");
  if (!normalized.startsWith("---\n")) {
    throw new Error(`${fileLabel}: missing frontmatter --- block`);
  }
  const endIdx = normalized.indexOf("\n---\n", 4);
  if (endIdx === -1) {
    throw new Error(`${fileLabel}: unclosed frontmatter --- block`);
  }
  const rawMeta = normalized.slice(4, endIdx);
  const body = normalized.slice(endIdx + 5);
  const map = new Map<string, string>();
  for (const line of rawMeta.split("\n")) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const colon = trimmed.indexOf(":");
    if (colon === -1) throw new Error(`${fileLabel}: invalid frontmatter line "${line}"`);
    map.set(trimmed.slice(0, colon).trim(), stripQuotes(trimmed.slice(colon + 1)));
  }
  const title = map.get("title");
  const description = map.get("description");
  const orderStr = map.get("order");
  if (!title) throw new Error(`${fileLabel}: frontmatter missing "title"`);
  if (!description) throw new Error(`${fileLabel}: frontmatter missing "description"`);
  const order = orderStr ? Number(orderStr) : Number.NaN;
  if (!Number.isFinite(order)) throw new Error(`${fileLabel}: frontmatter missing numeric "order"`);

  return {
    frontmatter: {
      title,
      navTitle: map.get("navTitle") || title,
      sectionTitle: map.get("sectionTitle") || null,
      groupTitle: map.get("groupTitle") || null,
      description,
      order,
    },
    body,
  };
}

function expandSnippets(body: string, fileLabel: string): string {
  return body
    .split("\n")
    .map((line) => {
      const rustMatch = /^\s*\{\{snippet:([a-z0-9-]+)\}\}\s*$/.exec(line);
      if (rustMatch) {
        const id = rustMatch[1]!;
        const found = SNIPPETS[id];
        if (!found) throw new Error(`${fileLabel}: missing Rust snippet "${id}" in examples/shop`);
        return `\`\`\`rust file="examples/shop/${found.file}" collapsible\n${found.code}\n\`\`\``;
      }
      const goMatch = /^\s*\{\{go-snippet:([a-z0-9-]+)\}\}\s*$/.exec(line);
      if (goMatch) {
        const id = goMatch[1]!;
        const found = SNIPPETS[`go:${id}`];
        if (!found) throw new Error(`${fileLabel}: missing Go snippet "${id}" in go/examples/shop`);
        return `\`\`\`go file="go/examples/shop/${found.file}" collapsible\n${found.code}\n\`\`\``;
      }
      const phpMatch = /^\s*\{\{php-snippet:([a-z0-9-]+)\}\}\s*$/.exec(line);
      if (phpMatch) {
        const id = phpMatch[1]!;
        const found = SNIPPETS[`php:${id}`];
        if (!found) throw new Error(`${fileLabel}: missing PHP snippet "${id}" in php/examples/shop`);
        return `\`\`\`php file="php/examples/shop/${found.file}" collapsible\n${found.code}\n\`\`\``;
      }
      return line;
    })
    .join("\n");
}

function splitTableRow(line: string): string[] {
  const inner = line.trim().replace(/^\|/, "").replace(/\|$/, "");
  const cells: string[] = [];
  let current = "";
  for (let i = 0; i < inner.length; i++) {
    if (inner[i] === "\\" && inner[i + 1] === "|") {
      current += "|";
      i++;
    } else if (inner[i] === "|") {
      cells.push(current.trim());
      current = "";
    } else {
      current += inner[i];
    }
  }
  cells.push(current.trim());
  return cells;
}

function slugifyHeading(text: string, used: Set<string>): string {
  const base =
    foldVietnamese(text.replace(/`/g, ""))
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "") || "section";
  let id = base;
  let n = 2;
  while (used.has(id)) {
    id = `${base}-${n++}`;
  }
  used.add(id);
  return id;
}

export function parseMarkdownDoc(
  source: string,
  fileLabel: string,
  edition: DocEdition,
  lang: Lang,
): ParsedMarkdownDoc {
  const { frontmatter, body } = parseFrontmatter(source, fileLabel);
  const lines = expandSnippets(body, fileLabel).split("\n");
  const blocks: DocBlockData[] = [];
  const headings: DocHeading[] = [];
  const usedIds = new Set<string>();

  let i = 0;
  while (i < lines.length) {
    const line = lines[i]!;
    const trimmed = line.trim();
    if (!trimmed) {
      i++;
      continue;
    }

    // Fenced code block
    const fence = /^```([a-zA-Z0-9_-]*)(.*)$/.exec(trimmed);
    if (fence) {
      const codeLang = fence[1] || "txt";
      const meta = fence[2] ?? "";
      const fileAttr = /\bfile="([^"]+)"/.exec(meta)?.[1];
      const collapsible = /\bcollapsible\b/.test(meta);
      const codeLines: string[] = [];
      i++;
      while (i < lines.length && !lines[i]!.trim().startsWith("```")) {
        codeLines.push(lines[i]!);
        i++;
      }
      if (i < lines.length) i++;
      const code = codeLines.join("\n");
      blocks.push({
        kind: "code",
        lang: codeLang,
        file: fileAttr,
        code,
        lines: highlightLines(code, undefined, codeLang),
        collapsible,
      });
      continue;
    }

    // Directives: :::preview, :::demo, :::cards
    if (trimmed.startsWith(":::")) {
      const previewMatch = /^:::preview\s+([a-z]+)$/.exec(trimmed);
      if (previewMatch && PREVIEW_KINDS.has(previewMatch[1] as DocPreviewKind)) {
        blocks.push({ kind: "preview", preview: previewMatch[1] as DocPreviewKind });
        i++;
        continue;
      }
      const showcaseMatch = /^:::showcase\s+([a-z0-9-]+)$/.exec(trimmed);
      if (showcaseMatch && SHOWCASE_KINDS.has(showcaseMatch[1] as DocShowcaseKind)) {
        blocks.push({ kind: "showcase", showcase: showcaseMatch[1] as DocShowcaseKind });
        i++;
        continue;
      }
      const galleryMatch = /^:::gallery\s+([a-z]+)$/.exec(trimmed);
      if (galleryMatch && GALLERY_SCOPES.has(galleryMatch[1] as DocGalleryScope)) {
        blocks.push({ kind: "gallery", scope: galleryMatch[1] as DocGalleryScope });
        i++;
        continue;
      }
      if (trimmed === ":::demo") {
        blocks.push({ kind: "demo" });
        i++;
        continue;
      }
      if (trimmed === ":::cards") {
        const items: DocCardLink[] = [];
        i++;
        while (i < lines.length && lines[i]!.trim() !== ":::") {
          const itemLine = lines[i]!.trim();
          if (itemLine.startsWith("- ")) {
            const parts = itemLine.slice(2).split("|").map((p) => p.trim());
            if (parts.length >= 3) {
              items.push({ slug: parts[0]!, title: parts[1]!, description: parts.slice(2).join(" | ") });
            }
          }
          i++;
        }
        if (i < lines.length) i++;
        if (items.length > 0) blocks.push({ kind: "cards", items });
        continue;
      }
    }

    // Headings h2 and h3
    const headingMatch = /^(#{2,3})\s+(.+?)(?:\s+\{#([a-z0-9-]+)\})?\s*$/.exec(trimmed);
    if (headingMatch) {
      const level = headingMatch[1]!.length === 2 ? 2 : 3;
      const text = headingMatch[2]!.trim();
      const explicitId = headingMatch[3];
      const id = explicitId ? (usedIds.add(explicitId), explicitId) : slugifyHeading(text, usedIds);
      headings.push({ id, level, text });
      blocks.push({ kind: level === 2 ? "h2" : "h3", id, text });
      i++;
      continue;
    }

    // Callouts: > [!NOTE] / > [!WARNING]
    const alertStart = /^>\s*\[!(NOTE|INFO|WARNING)\]\s*$/i.exec(trimmed);
    if (alertStart) {
      const tone = alertStart[1]!.toUpperCase() === "WARNING" ? "warn" : "info";
      const bodyParts: string[] = [];
      i++;
      while (i < lines.length && lines[i]!.trim().startsWith(">")) {
        const stripped = lines[i]!.trim().replace(/^>\s?/, "").trim();
        if (stripped) bodyParts.push(stripped);
        i++;
      }
      blocks.push({ kind: "callout", tone, text: bodyParts.join(" ") });
      continue;
    }

    // GFM Table
    if (trimmed.startsWith("|") && i + 1 < lines.length && /^\|\s*:?-+/.test(lines[i + 1]!.trim())) {
      const head = splitTableRow(trimmed);
      i += 2;
      const rows: string[][] = [];
      while (i < lines.length && lines[i]!.trim().startsWith("|")) {
        rows.push(splitTableRow(lines[i]!.trim()));
        i++;
      }
      blocks.push({ kind: "table", head, rows });
      continue;
    }

    // Unordered list
    if (/^-\s+/.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length && /^-\s+/.test(lines[i]!.trim())) {
        let current = lines[i]!.trim().replace(/^-\s+/, "");
        i++;
        while (i < lines.length && /^\s{2,}\S/.test(lines[i]!) && !/^-\s+/.test(lines[i]!.trim())) {
          current += ` ${lines[i]!.trim()}`;
          i++;
        }
        items.push(current);
      }
      blocks.push({ kind: "list", items });
      continue;
    }

    // Ordered steps
    if (/^\d+\.\s+/.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length && /^\d+\.\s+/.test(lines[i]!.trim())) {
        let current = lines[i]!.trim().replace(/^\d+\.\s+/, "");
        i++;
        while (i < lines.length && /^\s{2,}\S/.test(lines[i]!) && !/^\d+\.\s+/.test(lines[i]!.trim())) {
          current += ` ${lines[i]!.trim()}`;
          i++;
        }
        items.push(current);
      }
      blocks.push({ kind: "steps", items });
      continue;
    }

    // Paragraph
    const paraLines: string[] = [];
    while (
      i < lines.length &&
      lines[i]!.trim() &&
      !lines[i]!.trim().startsWith("```") &&
      !lines[i]!.trim().startsWith(":::") &&
      !/^#{2,3}\s+/.test(lines[i]!.trim()) &&
      !/^>\s*\[!/.test(lines[i]!.trim()) &&
      !lines[i]!.trim().startsWith("|") &&
      !/^-\s+/.test(lines[i]!.trim()) &&
      !/^\d+\.\s+/.test(lines[i]!.trim())
    ) {
      paraLines.push(lines[i]!.trim());
      i++;
    }
    if (paraLines.length > 0) {
      blocks.push({ kind: "p", text: paraLines.join(" ") });
    }
  }

  const firstParaBlock = blocks.find((b): b is Extract<DocBlockData, { kind: "p" }> => b.kind === "p");
  const firstParagraph = firstParaBlock?.text ?? frontmatter.description;

  return {
    frontmatter,
    headings,
    blocks,
    firstParagraph,
    exportedMarkdown: buildExportedMarkdown(frontmatter, blocks, edition, lang),
  };
}

function buildExportedMarkdown(
  frontmatter: DocFrontmatter,
  blocks: DocBlockData[],
  edition: DocEdition,
  lang: Lang,
): string {
  const out: string[] = [`# ${frontmatter.title}`, "", frontmatter.description];
  for (const block of blocks) {
    switch (block.kind) {
      case "p":
        out.push("", block.text);
        break;
      case "h2":
        out.push("", `## ${block.text}`);
        break;
      case "h3":
        out.push("", `### ${block.text}`);
        break;
      case "list":
        out.push("", ...block.items.map((item) => `- ${item}`));
        break;
      case "steps":
        out.push("", ...block.items.map((item, idx) => `${idx + 1}. ${item}`));
        break;
      case "callout": {
        const prefix =
          block.tone === "warn"
            ? lang === "vi"
              ? "**Lưu ý:**"
              : "**Warning:**"
            : lang === "vi"
              ? "**Ghi chú:**"
              : "**Note:**";
        out.push("", `> ${prefix} ${block.text}`);
        break;
      }
      case "code": {
        const commentHeader = block.file
          ? block.lang === "sh" || block.lang === "toml" || block.lang === "env"
            ? `# ${block.file}\n`
            : `// ${block.file}\n`
          : "";
        out.push("", `\`\`\`${block.lang}`, `${commentHeader}${block.code}`, "```");
        break;
      }
      case "table": {
        const sep = block.head.map(() => "---");
        out.push(
          "",
          `| ${block.head.join(" | ")} |`,
          `| ${sep.join(" | ")} |`,
          ...block.rows.map((r) => `| ${r.map((c) => c.replace(/\|/g, "\\|")).join(" | ")} |`),
        );
        break;
      }
      case "cards":
        out.push(
          "",
          ...block.items.map((c) => `- [${c.title}](${docPath(c.slug, lang, edition)}): ${c.description}`),
        );
        break;
      case "demo":
        out.push(
          "",
          lang === "vi"
            ? "- Demo trực tuyến: `/rust/admin` (Laravel for Rust) và `/go/admin` (Laravel Go) — tài khoản `admin@example.com`, mật khẩu `tinoleaf-demo-2026`. Cả ba bản Rust, Go và PHP dùng chung một hợp đồng `schema/v1` và bộ hiển thị React; chạy Shop PHP tại máy bằng `cd php/examples/shop && php artisan serve`."
            : "- Live demos: `/rust/admin` (Laravel for Rust) and `/go/admin` (Laravel Go) — account `admin@example.com`, password `tinoleaf-demo-2026`. Rust, Go, and PHP emit the same `schema/v1` contract and share the React renderer; run the PHP Shop app locally with `cd php/examples/shop && php artisan serve`.",
        );
        break;
      case "preview":
      case "showcase":
        break;
      case "gallery": {
        for (const grp of getGalleryGroups(block.scope)) {
          out.push("", `### ${COMPONENT_GROUP_LABELS[grp.key][lang]}`);
          out.push(
            "",
            ...grp.items.map(
              (item) =>
                `- [\`${componentDisplayName(item, edition)}\` — ${item.title[lang]}](${docPath(item.slug, lang, edition)}): ${item.summary[lang]}`,
            ),
          );
        }
        break;
      }
    }
  }
  out.push("");
  return out.join("\n");
}
