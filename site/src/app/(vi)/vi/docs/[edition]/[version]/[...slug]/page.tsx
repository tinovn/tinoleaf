import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getEditionSlugs } from "../../../../../../../lib/docs-loader";
import type { DocEdition } from "../../../../../../../lib/docs-types";
import { docMetadata } from "../../../../../../../lib/metadata";
import { DOC_VERSION, isDocEdition } from "../../../../../../../lib/routes";
import { SiteDocs } from "../../../../../../../views/docs";

export const dynamicParams = false;

export function generateStaticParams(): Array<{ edition: DocEdition; version: string; slug: string[] }> {
  const editions: DocEdition[] = ["rust", "go", "php"];
  return editions.flatMap((edition) =>
    getEditionSlugs(edition)
      .filter((s) => s.length > 0)
      .map((s) => ({
        edition,
        version: DOC_VERSION,
        slug: s.split("/"),
      })),
  );
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ edition: string; version: string; slug: string[] }>;
}): Promise<Metadata> {
  const { edition, version, slug } = await params;
  if (!isDocEdition(edition) || version !== DOC_VERSION) return {};
  return docMetadata(edition, slug.join("/"), "vi");
}

export default async function VietnameseDocSlugPage({
  params,
}: {
  params: Promise<{ edition: string; version: string; slug: string[] }>;
}) {
  const { edition, version, slug } = await params;
  if (!isDocEdition(edition) || version !== DOC_VERSION) notFound();
  return <SiteDocs lang="vi" edition={edition} slug={slug.join("/")} />;
}
