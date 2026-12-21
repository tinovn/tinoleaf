import type { Metadata } from "next";
import { notFound } from "next/navigation";
import type { DocEdition } from "../../../../../../lib/docs-types";
import { docMetadata } from "../../../../../../lib/metadata";
import { DOC_VERSION, isDocEdition } from "../../../../../../lib/routes";
import { SiteDocs } from "../../../../../../views/docs";

export const dynamicParams = false;

export function generateStaticParams(): Array<{ edition: DocEdition; version: string }> {
  return [
    { edition: "rust", version: DOC_VERSION },
    { edition: "go", version: DOC_VERSION },
    { edition: "php", version: DOC_VERSION },
  ];
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ edition: string; version: string }>;
}): Promise<Metadata> {
  const { edition, version } = await params;
  if (!isDocEdition(edition) || version !== DOC_VERSION) return {};
  return docMetadata(edition, "", "vi");
}

export default async function VietnameseDocIntroPage({
  params,
}: {
  params: Promise<{ edition: string; version: string }>;
}) {
  const { edition, version } = await params;
  if (!isDocEdition(edition) || version !== DOC_VERSION) notFound();
  return <SiteDocs lang="vi" edition={edition} slug="" />;
}
