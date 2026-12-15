import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { DOCS, type DocSlug } from "../../../../../content/docs-data";
import { docMetadata } from "../../../../../lib/metadata";
import { SiteDocs } from "../../../../../views/docs";

export const dynamicParams = false;

export function generateStaticParams(): Array<{ slug: DocSlug }> {
  return DOCS.map((d) => ({ slug: d.slug }));
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const page = DOCS.find((d) => d.slug === slug);
  if (!page) return {};
  return docMetadata(page.slug, "vi");
}

export default async function VietnameseDocPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const page = DOCS.find((d) => d.slug === slug);
  if (!page) notFound();
  return <SiteDocs slug={page.slug} />;
}
