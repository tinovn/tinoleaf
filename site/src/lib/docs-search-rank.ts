// Pure accent-insensitive Vietnamese search ranking for Tinoleaf documentation entries.
import type { SearchDocEntry } from "./docs-types";
import { foldVietnamese } from "./vietnamese-fold";

export interface SearchMatch {
  key: string;
  href: string;
  section: string;
  title: string;
  headingText: string | null;
  excerpt: string;
  score: number;
}

export function rankSearchEntries(entries: SearchDocEntry[], rawQuery: string): SearchMatch[] {
  const foldedQuery = foldVietnamese(rawQuery.trim());
  if (!foldedQuery) {
    return entries.slice(0, 8).map((entry) => ({
      key: entry.href,
      href: entry.href,
      section: entry.section,
      title: entry.title,
      headingText: null,
      excerpt: entry.excerpt,
      score: 1,
    }));
  }

  const terms = foldedQuery.split(/\s+/).filter(Boolean);
  const matches: SearchMatch[] = [];

  for (const entry of entries) {
    const fTitle = foldVietnamese(entry.title);
    const fSection = foldVietnamese(entry.section);
    const fExcerpt = foldVietnamese(entry.excerpt);
    const foldedHeadings = entry.headings.map((h) => ({ ...h, folded: foldVietnamese(h.text) }));
    const combined = `${fTitle} ${fSection} ${foldedHeadings.map((h) => h.folded).join(" ")} ${fExcerpt}`;

    if (!terms.every((term) => combined.includes(term))) {
      continue;
    }

    let score = 10;
    if (fTitle === foldedQuery) score += 120;
    else if (fTitle.startsWith(foldedQuery)) score += 80;
    else if (fTitle.includes(foldedQuery)) score += 55;
    if (terms.every((t) => fTitle.includes(t))) score += 35;
    if (terms.every((t) => fSection.includes(t))) score += 15;

    const bestHeading = foldedHeadings.find(
      (h) => h.folded.includes(foldedQuery) || terms.every((t) => h.folded.includes(t)),
    );
    if (bestHeading) {
      score += 30;
    }

    const titleMatchesAll = terms.every((t) => fTitle.includes(t));
    const targetHref = !titleMatchesAll && bestHeading ? `${entry.href}#${bestHeading.id}` : entry.href;

    matches.push({
      key: targetHref,
      href: targetHref,
      section: entry.section,
      title: entry.title,
      headingText: bestHeading ? bestHeading.text : null,
      excerpt: entry.excerpt,
      score,
    });
  }

  return matches.sort((a, b) => b.score - a.score).slice(0, 12);
}
