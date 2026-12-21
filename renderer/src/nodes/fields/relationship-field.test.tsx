import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { expect, it, vi } from "vitest";
import type { ApiClient } from "../../api/client";
import { ApiContext } from "../../api/queries";
import { vi as viText } from "../../i18n/vi";
import type { FieldContext } from "./field-props";
import type { Options, SelectField as Node } from "../../schema";
import { RelationshipField } from "./relationship-field";
import { describedBy, renderField } from "./test-helpers";

const fixture = JSON.parse(
  readFileSync(resolve(process.cwd(), "../schema/v1/fixtures/options.shop-categories.json"), "utf8"),
) as Options;

const fold = (s: string) =>
  s
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/[đĐ]/g, "d")
    .toLowerCase();

const field: Node = { type: "select", name: "category_id", label: "Danh mục" };
const control = () => screen.getByRole("combobox", { name: "Danh mục" }) as HTMLInputElement;

function setup(
  opts: { value?: string | null; error?: string; field?: Node; ctx?: Partial<FieldContext> } = {},
  impl?: ApiClient["options"] | Promise<Options>,
) {
  const options = vi.fn<ApiClient["options"]>();
  if (typeof impl === "function") {
    options.mockImplementation(impl);
  } else if (impl) {
    options.mockReturnValue(impl);
  } else {
    options.mockImplementation((_resource, _field, params) => {
      const q = fold(params?.q ?? "");
      const data = q ? fixture.data.filter((c) => fold(c.label).includes(q)) : fixture.data;
      return Promise.resolve({ data });
    });
  }
  const api = { options } as unknown as ApiClient;
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>
      <ApiContext.Provider value={api}>{children}</ApiContext.Provider>
    </QueryClientProvider>
  );
  const result = renderField(RelationshipField, { field: opts.field ?? field, value: opts.value, error: opts.error, ctx: opts.ctx, wrapper });
  return { ...result, options };
}

it("loads the choices of the field for the record being edited", async () => {
  const { options } = setup({ value: "4", ctx: { recordKey: "1" } });
  await waitFor(() => expect(control().value).toBe("Bánh ngọt"));
  expect(options).toHaveBeenCalledTimes(1);
  expect(options.mock.calls[0]?.slice(0, 3)).toEqual(["products", "category_id", { record: "1" }]);
  expect(options.mock.calls[0]?.[3]).toBeInstanceOf(AbortSignal);
});

it("shows the placeholder while nothing is chosen", async () => {
  const { unmount, options } = setup();
  await waitFor(() => expect(options).toHaveBeenCalled());
  expect(control().placeholder).toBe(viText.selectPlaceholder);
  unmount();
  setup({ field: { ...field, placeholder: "Chọn danh mục" } });
  expect(control().placeholder).toBe("Chọn danh mục");
});

it("picks a choice with the keyboard and sends its value", async () => {
  const user = userEvent.setup();
  const { onChange } = setup();
  await user.click(control());
  expect(await screen.findByRole("option", { name: "Bánh kem" })).toBeTruthy();
  await user.keyboard("{ArrowDown}{Enter}");
  expect(onChange).toHaveBeenLastCalledWith("4");
  expect(screen.queryByRole("listbox")).toBeNull();
  expect(control().value).toBe("Bánh ngọt");
});

it("closes the list with Escape without changing the value", async () => {
  const user = userEvent.setup();
  const { onChange } = setup({ value: "3" });
  await user.click(control());
  expect(await screen.findByRole("listbox")).toBeTruthy();
  await user.keyboard("{ArrowDown}{Escape}");
  expect(screen.queryByRole("listbox")).toBeNull();
  expect(onChange).not.toHaveBeenCalled();
  expect(control().value).toBe("Bánh kem");
});

it("queries _options with q when typing and picks a server-filtered choice", async () => {
  const user = userEvent.setup();
  const { onChange, options } = setup({ ctx: { recordKey: "1" } });
  await user.click(control());
  await screen.findByRole("option", { name: "Bánh kem" });
  await user.type(control(), "ngot");
  await waitFor(() => {
    expect(options).toHaveBeenCalledWith("products", "category_id", { q: "ngot", record: "1" }, expect.any(AbortSignal));
  });
  await waitFor(() => {
    expect(screen.getAllByRole("option").map((o) => o.textContent)).toEqual(["Bánh ngọt"]);
  });
  await user.keyboard("{Enter}");
  expect(onChange).toHaveBeenLastCalledWith("4");
  expect(control().value).toBe("Bánh ngọt");
});

it("shows loading state while server options are in flight and keeps a picked out-of-page choice", async () => {
  const user = userEvent.setup();
  let resolveSearch: ((value: Options) => void) | undefined;
  const { onChange } = setup({ value: "3", ctx: { labels: { category_id: "Bánh kem" } } }, (_r, _f, params) => {
    if (params?.q === "dac") {
      return new Promise<Options>((resolve) => {
        resolveSearch = resolve;
      });
    }
    return Promise.resolve(fixture);
  });
  await user.click(control());
  await screen.findByRole("option", { name: "Bánh kem" });
  await user.clear(control());
  await user.type(control(), "dac");
  await waitFor(() => {
    expect(resolveSearch).toBeTypeOf("function");
    expect(screen.getByRole("listbox").getAttribute("aria-busy")).toBe("true");
  });
  expect(screen.getByRole("status").textContent).toContain("Đang tải");

  if (!resolveSearch) throw new Error('expected options query for "dac" to be in flight');
  resolveSearch({ data: [{ value: "99", label: "Bánh đặc biệt" }] });
  const remoteOption = await screen.findByRole("option", { name: "Bánh đặc biệt" });
  await user.click(remoteOption);
  expect(onChange).toHaveBeenLastCalledWith("99");
  expect(control().value).toBe("Bánh đặc biệt");
});

it("shows the saved choice from the record labels before the list loads", () => {
  setup({ value: "3", ctx: { labels: { category_id: "Bánh kem" } } }, new Promise<Options>(() => {}));
  expect(control().value).toBe("Bánh kem");
});

it("keeps the saved choice first when the list does not have it", async () => {
  const user = userEvent.setup();
  const { options } = setup({ value: "9", ctx: { labels: { category_id: "Bánh mì" } } });
  await waitFor(() => expect(options).toHaveBeenCalled());
  await user.click(control());
  await screen.findByRole("option", { name: "Bánh kem" });
  expect(screen.getAllByRole("option").map((o) => o.textContent)).toEqual(["Bánh mì", "Bánh kem", "Bánh ngọt"]);
  expect(control().value).toBe("Bánh mì");
});

it("shows the error, marks the control invalid, and links hint and error via aria-describedby", () => {
  setup({ field: { ...field, hint: "Chọn danh mục chính" }, error: "Chọn một danh mục" });
  expect(screen.getByText("Chọn một danh mục").id).toBe("e");
  expect(screen.getByText("Chọn danh mục chính").id).toBe("h");
  expect(control().getAttribute("aria-invalid")).toBe("true");
  expect(describedBy(control())).toEqual(["h", "e"]);
});

it("reports leaving the field once focus is outside it", async () => {
  const user = userEvent.setup();
  const { onBlur } = setup();
  await user.click(control());
  expect(onBlur).not.toHaveBeenCalled();
  await user.tab();
  expect(onBlur).toHaveBeenCalledTimes(1);
});

it("is disabled when the field is", () => {
  setup({ field: { ...field, disabled: true } });
  expect(control().disabled).toBe(true);
});
