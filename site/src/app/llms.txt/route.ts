import { getLlmsTxt } from "../../lib/docs-loader";

export const dynamic = "force-static";

export function GET(): Response {
  return new Response(getLlmsTxt(), {
    headers: { "Content-Type": "text/plain; charset=utf-8" },
  });
}
