// Harness of widget tests: a fresh query client without retries, a fake API whose `widget` each test answers,
// tino-ui with a recorded navigate, and the Vietnamese widget context of the shop fixtures.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { render } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { vi } from "vitest";
import { createApiClient, type ApiClient } from "../../api/client";
import { ApiContext } from "../../api/queries";
import { createSessionGuard } from "../../api/session-guard";
import { vi as viText } from "../../i18n/vi";
import { TinoUIProvider } from "../../tino-ui";
import type { WidgetContext } from "./widget-props";

const dir = resolve(process.cwd(), "../schema/v1/fixtures");
export const fixture = <T,>(name: string): T => JSON.parse(readFileSync(`${dir}/${name}.json`, "utf8")) as T;

export const ctx: WidgetContext = { locale: "vi", timezone: "Asia/Ho_Chi_Minh", text: viText, base: "/admin" };

export type WidgetAnswer = ApiClient["widget"];

/** A request that never answers: the widget stays in its loading state. */
export const pending: WidgetAnswer = () => new Promise(() => {});

export function renderWidget(ui: ReactNode, answer: WidgetAnswer) {
  const widget = vi.fn<WidgetAnswer>(answer);
  const navigate = vi.fn<(href: string) => void>();
  const api = { widget } as unknown as ApiClient;
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const result = render(
    <QueryClientProvider client={client}>
      <ApiContext.Provider value={api}>
        <TinoUIProvider navigate={navigate}>{ui}</TinoUIProvider>
      </ApiContext.Provider>
    </QueryClientProvider>,
  );
  return { ...result, widget, navigate };
}

/** `widget` of the real API client in front of a server that answers every request with `status` and `body`. */
export function serverAnswer(status: number, body: unknown): WidgetAnswer {
  const api = createApiClient({
    base: ctx.base,
    guard: createSessionGuard({ reload: () => {}, toLogin: () => {} }),
    fetch: () => Promise.resolve(new Response(JSON.stringify(body), { status })),
    cookie: () => "",
  });
  return (id, range) => api.widget(id, range);
}
