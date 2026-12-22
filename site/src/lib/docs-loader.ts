// Build-time loader reading `site/content/docs/{rust|go|php}/{vi|en}/**/*.md` into typed navigation trees,
// static search indexes, and `/llms.txt`. Cached in memory across `next build` static workers.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import type { Lang } from "../i18n";
import type {
  DocEdition,
  DocNavPage,
  DocNavSection,
  DocNavTree,
  LoadedDocPage,
  SearchDocEntry,
} from "./docs-types";
import { GITHUB_REPO_URL } from "./install-commands";
import { parseMarkdownDoc } from "./markdown-parser";
import { docMarkdownPath, docPath, SITE_URL } from "./routes";

const CONTENT_ROOT = resolve(process.cwd(), "content/docs");
const CONTENT_ROOT_FALLBACK = resolve(process.cwd(), "site/content/docs");

function resolveContentRoot(): string {
  if (existsSync(CONTENT_ROOT)) return CONTENT_ROOT;
  if (existsSync(CONTENT_ROOT_FALLBACK)) return CONTENT_ROOT_FALLBACK;
  throw new Error(`docs-loader: content/docs directory not found from ${process.cwd()}`);
}

interface EditionBundle {
  tree: DocNavTree;
  pagesBySlug: Map<string, LoadedDocPage>;
}

const bundleCache = new Map<string, EditionBundle>();

function walkMarkdownFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true })
    .sort((a, b) => a.name.localeCompare(b.name))
    .flatMap((entry) => {
      const full = join(dir, entry.name);
      if (entry.isDirectory()) return walkMarkdownFiles(full);
      return entry.isFile() && entry.name.endsWith(".md") ? [full] : [];
    });
}

function fileRelToSlug(relPath: string): { slug: string; section: string | null; isSectionOverview: boolean } {
  const normalized = relPath.replace(/\\/g, "/");
  if (normalized === "index.md") {
    return { slug: "", section: null, isSectionOverview: false };
  }
  const withoutExt = normalized.replace(/\.md$/, "");
  const parts = withoutExt.split("/");
  if (parts.length === 2 && parts[1] === "index") {
    return { slug: parts[0]!, section: parts[0]!, isSectionOverview: true };
  }
  if (parts.length === 2) {
    return { slug: `${parts[0]}/${parts[1]}`, section: parts[0]!, isSectionOverview: false };
  }
  throw new Error(`docs-loader: unsupported doc path "${relPath}" (expected index.md, <section>/index.md, or <section>/<page>.md)`);
}

function loadEditionBundle(edition: DocEdition, lang: Lang): EditionBundle {
  const key = `${edition}:${lang}`;
  const cached = bundleCache.get(key);
  if (cached) return cached;

  const baseDir = join(resolveContentRoot(), edition, lang);
  if (!existsSync(baseDir)) {
    throw new Error(`docs-loader: missing directory ${baseDir}`);
  }

  const files = walkMarkdownFiles(baseDir);
  const pagesBySlug = new Map<string, LoadedDocPage>();
  const sectionOverviews: Array<{ id: string; order: number; title: string; page: LoadedDocPage }> = [];
  const sectionChildren = new Map<string, LoadedDocPage[]>();
  let introPage: LoadedDocPage | null = null;

  for (const file of files) {
    const rel = relative(baseDir, file);
    const { slug, section, isSectionOverview } = fileRelToSlug(rel);
    const raw = readFileSync(file, "utf8");
    const parsed = parseMarkdownDoc(raw, `${edition}/${lang}/${rel}`, edition, lang);

    const loaded: LoadedDocPage = {
      edition,
      slug,
      section,
      sectionTitle: parsed.frontmatter.sectionTitle,
      groupTitle: parsed.frontmatter.groupTitle,
      title: parsed.frontmatter.title,
      navTitle: parsed.frontmatter.navTitle,
      description: parsed.frontmatter.description,
      order: parsed.frontmatter.order,
      headings: parsed.headings,
      blocks: parsed.blocks,
      exportedMarkdown: parsed.exportedMarkdown,
    };

    pagesBySlug.set(slug, loaded);

    if (slug === "") {
      introPage = loaded;
    } else if (isSectionOverview && section) {
      sectionOverviews.push({
        id: section,
        order: loaded.order,
        title: loaded.sectionTitle ?? loaded.title,
        page: loaded,
      });
    } else if (section) {
      const list = sectionChildren.get(section) ?? [];
      list.push(loaded);
      sectionChildren.set(section, list);
    }
  }

  if (!introPage) {
    throw new Error(`docs-loader: missing ${edition}/${lang}/index.md`);
  }

  sectionOverviews.sort((a, b) => a.order - b.order || a.id.localeCompare(b.id));

  const toNavPage = (p: LoadedDocPage): DocNavPage => ({
    slug: p.slug,
    title: p.title,
    navTitle: p.navTitle,
    groupTitle: p.groupTitle,
    description: p.description,
    section: p.section,
  });

  const sections: DocNavSection[] = sectionOverviews.map((sec) => {
    sec.page.sectionTitle = sec.title;
    const children = (sectionChildren.get(sec.id) ?? []).sort(
      (a, b) => a.order - b.order || a.slug.localeCompare(b.slug),
    );
    for (const child of children) {
      child.sectionTitle = sec.title;
    }
    return {
      id: sec.id,
      title: sec.title,
      overviewSlug: sec.page.slug,
      items: [toNavPage(sec.page), ...children.map(toNavPage)],
    };
  });

  const introNav = toNavPage(introPage);
  const flatOrder: DocNavPage[] = [introNav, ...sections.flatMap((s) => s.items)];
  const allSlugs = flatOrder.map((p) => p.slug);

  const bundle: EditionBundle = {
    tree: {
      edition,
      intro: introNav,
      sections,
      flatOrder,
      allSlugs,
    },
    pagesBySlug,
  };
  bundleCache.set(key, bundle);
  return bundle;
}

export function getDocNavTree(edition: DocEdition, lang: Lang): DocNavTree {
  return loadEditionBundle(edition, lang).tree;
}

export function getEditionSlugs(edition: DocEdition): string[] {
  return loadEditionBundle(edition, "en").tree.allSlugs;
}

export function getDocPage(edition: DocEdition, lang: Lang, slug: string): LoadedDocPage | null {
  const clean = slug.replace(/^\/+|\/+$/g, "");
  return loadEditionBundle(edition, lang).pagesBySlug.get(clean) ?? null;
}

export function getSearchIndex(lang: Lang, edition: DocEdition): SearchDocEntry[] {
  const bundle = loadEditionBundle(edition, lang);
  const introLabel = lang === "vi" ? "Giới thiệu" : "Introduction";
  return bundle.tree.flatOrder.map((navPage) => {
    const full = bundle.pagesBySlug.get(navPage.slug)!;
    const firstPara = full.blocks.find((b) => b.kind === "p");
    const rawExcerpt = firstPara && firstPara.kind === "p" ? `${full.description} ${firstPara.text}` : full.description;
    return {
      href: docPath(full.slug, lang, edition),
      section: full.sectionTitle ?? introLabel,
      title: full.title,
      headings: full.headings,
      excerpt: rawExcerpt.replace(/`/g, "").slice(0, 260),
    };
  });
}

export function getLlmsTxt(): string {
  const lines: string[] = [
    "# Tinoleaf",
    "",
    "> Typed admin panels for Laravel for Rust, Laravel Go, and Laravel PHP. Servers declare resources, tables, forms, policies, and dashboard widgets in typed Rust, Go, or PHP and emit language-neutral JSON schema v1 rendered by an embedded React interface built on Tino Design System v2.",
    "",
    `- Source repository: ${GITHUB_REPO_URL}`,
    `- 12 sample industries in the browser, no sign-in: ${SITE_URL}/demo`,
    `- Live Rust demo: ${SITE_URL}/rust/admin`,
    `- Live Go demo: ${SITE_URL}/go/admin`,
  ];

  const editions: Array<{ id: DocEdition; heading: string }> = [
    { id: "rust", heading: "Rust Edition — Laravel for Rust (0.x)" },
    { id: "go", heading: "Go Edition — Laravel Go (0.x)" },
    { id: "php", heading: "PHP Edition — Laravel PHP (0.x)" },
  ];

  for (const ed of editions) {
    const bundle = loadEditionBundle(ed.id, "en");
    const intro = bundle.pagesBySlug.get("")!;
    lines.push("", `## ${ed.heading}`, "");
    lines.push(`- [${intro.title}](${SITE_URL}${docMarkdownPath("", "en", ed.id)}): ${intro.description}`);
    for (const sec of bundle.tree.sections) {
      lines.push("", `### ${sec.title}`, "");
      for (const item of sec.items) {
        lines.push(`- [${item.title}](${SITE_URL}${docMarkdownPath(item.slug, "en", ed.id)}): ${item.description}`);
      }
    }
  }

  lines.push("");
  return lines.join("\n");
}
