// Every fixture of schema/v1 passes the JSON Schema (the contract), and every Page fixture renders.
import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import { Ajv2020 } from "ajv/dist/2020.js";
import { describe, expect, it } from "vitest";
import { createApiClient } from "./api/client";
import { ApiContext, createQueryClient } from "./api/queries";
import { createSessionGuard } from "./api/session-guard";
import { TextProvider } from "./i18n";
import { SchemaPage } from "./pages/schema-page";
import { createRouter, RouterContext } from "./router";
import { ToastProvider } from "./tino-ui";
import { parseBoot, type Page } from "./schema";

// Vitest runs from renderer/ (pnpm -C renderer test); import.meta.url is not a file URL under jsdom.
const dir = `${resolve(process.cwd(), "../schema/v1")}/`;
const schema = JSON.parse(readFileSync(`${dir}tinoleaf.schema.json`, "utf8")) as object;
const fixtures = readdirSync(`${dir}fixtures`)
  .filter((name) => name.endsWith(".json"))
  .map((name) => [name, JSON.parse(readFileSync(`${dir}fixtures/${name}`, "utf8")) as unknown] as const);

// "page.shop-products-list.json" → $defs/Page; "validation-error.login.json" → $defs/ValidationError.
const defOf = (name: string) => {
  if (name.startsWith("widget-data.chart-")) return "ChartWidgetData";
  if (name.startsWith("global-search.")) return "GlobalSearchResponse";
  return name
    .split(".")[0]!
    .split("-")
    .map((w) => w[0]!.toUpperCase() + w.slice(1))
    .join("");
};

describe("schema/v1 fixtures", () => {
  const ajv = new Ajv2020({ allErrors: true, strict: false });
  ajv.addSchema(schema, "tinoleaf");

  it("has fixtures", () => {
    expect(fixtures.length).toBeGreaterThanOrEqual(20);
  });

  it.each(fixtures)("%s passes the JSON Schema", (name, value) => {
    const validate = ajv.getSchema(`tinoleaf#/$defs/${defOf(name)}`);
    expect(validate, `no $defs/${defOf(name)}`).toBeDefined();
    const ok = validate!(value);
    expect(validate!.errors ?? [], name).toEqual([]);
    expect(ok).toBe(true);
  });

  it("rejects empty Section and empty Form without tabs", () => {
    const validateSection = ajv.getSchema("tinoleaf#/$defs/Section")!;
    expect(validateSection({ fields: [] })).toBe(false);
    expect(validateSection({ fields: [], items: [] })).toBe(false);
    expect(validateSection({})).toBe(false);

    const validateForm = ajv.getSchema("tinoleaf#/$defs/Form")!;
    expect(validateForm({ sections: [] })).toBe(false);
    expect(validateForm({ sections: [], tabs: [] })).toBe(false);
    expect(validateForm({})).toBe(false);
  });

  it("rejects invalid DetachRequest, CsvImportResult with row_errors, and >20 GlobalSearchResponse hits", () => {
    const validateDetach = ajv.getSchema("tinoleaf#/$defs/DetachRequest")!;
    expect(validateDetach({ ids: [] })).toBe(false);
    expect(validateDetach({ ids: Array.from({ length: 101 }, (_, i) => String(i + 1)) })).toBe(false);

    const validateCsvOk = ajv.getSchema("tinoleaf#/$defs/CsvImportResult")!;
    expect(
      validateCsvOk({
        imported: 1,
        notification: { status: "success", title: "OK" },
        row_errors: [],
      }),
    ).toBe(false);
    expect(validateCsvOk({ imported: 0, notification: { status: "success", title: "OK" } })).toBe(false);

    const validateSearch = ajv.getSchema("tinoleaf#/$defs/GlobalSearchResponse")!;
    expect(
      validateSearch({
        hits: Array.from({ length: 21 }, (_, i) => ({
          resource: "products",
          resource_label: "Sản phẩm",
          key: String(i + 1),
          title: `Item ${i + 1}`,
          href: `/admin/products/${i + 1}`,
        })),
      }),
    ).toBe(false);

    const validateHit = ajv.getSchema("tinoleaf#/$defs/GlobalSearchHit")!;
    expect(
      validateHit({
        resource: "products",
        resource_label: "Sản phẩm",
        icon: "not-an-icon",
        key: "1",
        title: "Bánh",
        href: "/admin/products/1",
      }),
    ).toBe(false);
  });

  it("boot.shop parses as Boot", () => {
    const boot = fixtures.find(([n]) => n === "boot.shop.json")![1];
    expect(parseBoot(JSON.stringify(boot)).panel.path).toBe("/admin");
    expect(() => parseBoot(JSON.stringify({ ...(boot as object), schema: 2 }))).toThrow(/schema 2/);
    expect(() => parseBoot(undefined)).toThrow();
  });
});

describe("Page fixtures render", () => {
  const pages = fixtures.filter(([name]) => name.startsWith("page."));
  const rows = fixtures.find(([n]) => n === "rows.shop-products.json")![1];
  const infolistRecord = fixtures.find(([n]) => n === "infolist-record.shop-order.json")![1];

  it.each(pages)("%s", async (_name, value) => {
    const page = value as Page;
    const api = createApiClient({
      base: "/admin",
      guard: createSessionGuard({ reload: () => {}, toLogin: () => {} }),
      fetch: async (input) => {
        const url = String(input);
        const body = url.includes("/_rows/") ? rows : url.includes("/_infolist/") ? infolistRecord : page;
        return new Response(JSON.stringify(body), { status: 200 });
      },
      cookie: () => "",
    });
    render(
      <QueryClientProvider client={createQueryClient()}>
        <ApiContext.Provider value={api}>
          <RouterContext.Provider value={createRouter()}>
            <TextProvider locale="vi">
              <ToastProvider>
                <SchemaPage pageId="x" />
              </ToastProvider>
            </TextProvider>
          </RouterContext.Provider>
        </ApiContext.Provider>
      </QueryClientProvider>,
    );
    expect(await screen.findByRole("heading", { name: page.page.title })).toBeTruthy();
  });
});
