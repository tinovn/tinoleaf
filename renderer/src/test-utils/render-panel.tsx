// Whole app (router, provider, API client, toasts) on a fake server built from the schema/v1 fixtures. Tests pass
// `routes` to answer or override a request; every request is recorded with its method and JSON body.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { render } from "@testing-library/react";
import { createApiClient } from "../api/client";
import { createQueryClient } from "../api/queries";
import { createSessionGuard } from "../api/session-guard";
import { App, type AppProps } from "../app";
import { createRouter, goToLogin } from "../router";
import type { Boot } from "../schema";

const dir = resolve(process.cwd(), "../schema/v1/fixtures");
export const fixture = (name: string): unknown => JSON.parse(readFileSync(`${dir}/${name}.json`, "utf8"));
export const boot = fixture("boot.shop") as Boot;

export interface SentRequest {
  method: string;
  url: URL;
  body: unknown;
}

/** Answer for a request, or undefined to fall through to the default fixtures. */
export type Route = (req: SentRequest) => Response | undefined;

export const json = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(body === undefined ? null : JSON.stringify(body), { status, headers });

const PAGES: Record<string, string> = {
  "": "page.shop-dashboard",
  products: "page.shop-products-list",
  "products/create": "page.shop-products-create",
  profile: "page.profile",
};

function defaults(req: SentRequest): Response {
  const path = req.url.pathname.replace(/^\/admin\//, "");
  if (path === "_me") return json(fixture("me.admin"));
  if (path === "_schema") {
    const page = req.url.searchParams.get("page") ?? "";
    if (PAGES[page]) return json(fixture(PAGES[page]));
    const edit = /^products\/([^/]+)\/edit$/.exec(page);
    if (edit) {
      const body = fixture("page.shop-products-edit") as { page: { record_key: string } };
      body.page.record_key = edit[1]!;
      return json(body);
    }
    return json({ message: "Not Found" }, 404);
  }
  if (path === "_rows/products") return json(fixture("rows.shop-products"));
  if (path.startsWith("_options/")) return json(fixture("options.shop-categories"));
  if (path.startsWith("_records/products/") && req.method === "GET") return json(fixture("record.shop-product"));
  if (path === "_widgets/tong-quan") return json(fixture("stats-data.shop"));
  if (path === "_widgets/don-moi-nhat") return json(fixture("table-widget-data.shop-orders"));
  if (path === "_logout" && req.method === "POST") return new Response(null, { status: 204 });
  return json({ message: "Not Found" }, 404);
}

export function renderPanel(
  path: string,
  routes: Route[] = [],
  panelBoot: Boot = boot,
  host: Pick<AppProps, "blocks" | "topbarEnd" | "overlays" | "search"> = {},
) {
  window.history.replaceState(null, "", path);
  const requests: SentRequest[] = [];
  const fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    const req: SentRequest = {
      method: init?.method ?? "GET",
      url: new URL(String(input), "http://panel.test"),
      body: typeof init?.body === "string" ? (JSON.parse(init.body) as unknown) : init?.body,
    };
    requests.push(req);
    for (const route of routes) {
      const res = route(req);
      if (res) return res;
    }
    return defaults(req);
  };
  const router = createRouter();
  const api = createApiClient({
    base: panelBoot.panel.path,
    guard: createSessionGuard({ reload: () => {}, toLogin: () => goToLogin(router, panelBoot.panel.path) }),
    fetch,
    cookie: () => "XSRF-TOKEN=t",
  });
  const utils = render(
    <App boot={panelBoot} router={router} api={api} queryClient={createQueryClient()} {...host} />,
  );
  const sent = (method: string, path: string) =>
    requests.filter((r) => r.method === method && r.url.pathname === `/admin/${path}`);
  return { ...utils, router, requests, sent };
}
