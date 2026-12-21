import type { Lang } from "../../../../i18n";
import { getSearchIndex } from "../../../../lib/docs-loader";
import type { DocEdition } from "../../../../lib/docs-types";

export const dynamic = "force-static";
export const dynamicParams = false;

const INDEX_KEYS = [
  "en-rust.json",
  "en-go.json",
  "en-php.json",
  "vi-rust.json",
  "vi-go.json",
  "vi-php.json",
] as const;

export function generateStaticParams(): Array<{ index: string }> {
  return INDEX_KEYS.map((index) => ({ index }));
}

export async function GET(_req: Request, { params }: { params: Promise<{ index: string }> }): Promise<Response> {
  const { index } = await params;
  const match = /^(en|vi)-(rust|go|php)\.json$/.exec(index);
  if (!match) return new Response("Not Found", { status: 404 });
  const data = getSearchIndex(match[1] as Lang, match[2] as DocEdition);
  return new Response(JSON.stringify(data), {
    headers: { "Content-Type": "application/json; charset=utf-8" },
  });
}
