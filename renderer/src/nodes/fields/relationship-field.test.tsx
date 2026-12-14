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
import { renderField } from "./test-helpers";

const fixture = JSON.parse(
  readFileSync(resolve(process.cwd(), "../schema/v1/fixtures/options.shop-categories.json"), "utf8"),
) as Options;

const field: Node = { type: "select", name: "category_id", label: "Danh mục" };
const control = () => screen.getByRole("combobox", { name: "Danh mục" }) as HTMLInputElement;

function setup(opts: { value?: string | null; error?: string; field?: Node; ctx?: Partial<FieldContext> } = {}, load?: Promise<Options>) {
  const options = vi.fn<ApiClient["options"]>().mockReturnValue(load ?? Promise.resolve(fixture));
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

it("filters the loaded choices while typing, accents ignored", async () => {
  const user = userEvent.setup();
  const { onChange } = setup();
  await user.click(control());
  await screen.findByRole("option", { name: "Bánh kem" });
  await user.type(control(), "ngot");
  expect(screen.getAllByRole("option").map((o) => o.textContent)).toEqual(["Bánh ngọt"]);
  await user.keyboard("{Enter}");
  expect(onChange).toHaveBeenLastCalledWith("4");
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

it("shows the error and marks the control invalid", () => {
  setup({ error: "Chọn một danh mục" });
  expect(screen.getByText("Chọn một danh mục").id).toBe("e");
  expect(control().getAttribute("aria-invalid")).toBe("true");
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
