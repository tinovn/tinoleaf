import { fireEvent, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";
import type { ApiClient } from "../../api/client";
import { ApiContext } from "../../api/queries";
import type { MultiSelectField as Node, Options } from "../../schema";
import type { FieldContext } from "./field-props";
import { MultiSelectField, MultiSelectRelationshipField } from "./multi-select-field";
import { describedBy, renderField } from "./test-helpers";

const staticField: Node = {
  type: "multi_select",
  name: "allergens",
  label: "Chất gây dị ứng",
  options: [
    { value: "milk", label: "Sữa" },
    { value: "egg", label: "Trứng" },
    { value: "nut", label: "Hạt" },
    { value: "gluten", label: "Gluten" },
  ],
  searchable: true,
};

const combobox = (label = "Chất gây dị ứng") => screen.getByRole("combobox", { name: label }) as HTMLInputElement;

describe("MultiSelectField (static)", () => {
  it("opens listbox, toggles multiple options, and removes pills with Backspace or remove button", async () => {
    const user = userEvent.setup();
    const { onChange } = renderField(MultiSelectField, { field: staticField, value: [] });

    await user.click(combobox());
    const listbox = screen.getByRole("listbox", { name: "Chất gây dị ứng" });
    expect(listbox.getAttribute("aria-multiselectable")).toBe("true");

    await user.click(screen.getByRole("option", { name: "Sữa" }));
    expect(onChange).toHaveBeenLastCalledWith(["milk"]);
    // Stays open for multi-pick
    expect(screen.getByRole("listbox")).toBeTruthy();

    await user.click(screen.getByRole("option", { name: "Trứng" }));
    expect(onChange).toHaveBeenLastCalledWith(["milk", "egg"]);

    await user.keyboard("{Escape}");
    expect(screen.queryByRole("listbox")).toBeNull();

    // Backspace removes the last pill when query is empty
    await user.keyboard("{Backspace}");
    expect(onChange).toHaveBeenLastCalledWith(["milk"]);

    // Click remove button removes the specific pill
    await user.click(screen.getByRole("button", { name: "Gỡ Sữa" }));
    expect(onChange).toHaveBeenLastCalledWith([]);
  });

  it("filters locally without accents and supports keyboard selection", async () => {
    const user = userEvent.setup();
    const { onChange } = renderField(MultiSelectField, { field: staticField, value: [] });

    await user.click(combobox());
    await user.type(combobox(), "trung");
    expect(screen.getAllByRole("option").map((o) => o.textContent)).toEqual(["Trứng"]);

    await user.keyboard("{Enter}");
    expect(onChange).toHaveBeenLastCalledWith(["egg"]);

    await user.clear(combobox());
    await user.type(combobox(), "khong-co");
    expect(screen.getByText("Không tìm thấy lựa chọn phù hợp")).toBeTruthy();
  });

  it("links hint and error via aria-describedby and supports disabled state", () => {
    const { unmount } = renderField(MultiSelectField, {
      field: { ...staticField, hint: "Chọn tối đa 3 mục" },
      error: "Chọn tối đa 3 mục.",
    });
    expect(combobox().getAttribute("aria-invalid")).toBe("true");
    expect(describedBy(combobox())).toEqual(["h", "e"]);
    unmount();

    renderField(MultiSelectField, {
      field: { ...staticField, disabled: true },
      value: ["milk"],
    });
    expect(combobox().disabled).toBe(true);
    expect(screen.queryByRole("button", { name: "Gỡ Sữa" })).toBeNull();
  });
});

describe("MultiSelectRelationshipField (remote _options)", () => {
  const relField: Node = { type: "multi_select", name: "tag_ids", label: "Nhãn phân loại" };
  const allTags: Options = {
    data: [
      { value: "1", label: "Bán chạy" },
      { value: "2", label: "Sinh nhật" },
      { value: "3", label: "Ít ngọt" },
    ],
  };

  function setupRemote(
    opts: { value?: string[]; ctx?: Partial<FieldContext> } = {},
    impl?: ApiClient["options"],
  ) {
    const options = vi.fn<ApiClient["options"]>();
    options.mockImplementation(
      impl ??
        ((_r, _f, params) => {
          const q = (params?.q ?? "").toLowerCase();
          const data = q ? allTags.data.filter((c) => c.label.toLowerCase().includes(q)) : allTags.data;
          return Promise.resolve({ data });
        }),
    );
    const api = { options } as unknown as ApiClient;
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const wrapper = ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={client}>
        <ApiContext.Provider value={api}>{children}</ApiContext.Provider>
      </QueryClientProvider>
    );
    const result = renderField(MultiSelectRelationshipField, {
      field: relField,
      value: opts.value ?? [],
      ctx: opts.ctx,
      wrapper,
    });
    return { ...result, options };
  }

  it("shows saved labels from ctx.multiLabels before remote options load", () => {
    setupRemote(
      { value: ["1", "2"], ctx: { multiLabels: { tag_ids: { "1": "Bán chạy", "2": "Sinh nhật" } } } },
      () => new Promise<Options>(() => {}),
    );
    expect(screen.getByText("Bán chạy")).toBeTruthy();
    expect(screen.getByText("Sinh nhật")).toBeTruthy();
  });

  it("queries _options with debounced q and keeps picked labels across searches", async () => {
    const user = userEvent.setup();
    const { onChange, options } = setupRemote({ ctx: { recordKey: "5" } });

    await user.click(combobox("Nhãn phân loại"));
    await screen.findByRole("option", { name: "Bán chạy" });
    expect(options).toHaveBeenCalledWith("products", "tag_ids", { record: "5" }, expect.any(AbortSignal));

    await user.click(screen.getByRole("option", { name: "Bán chạy" }));
    expect(onChange).toHaveBeenLastCalledWith(["1"]);

    await user.type(combobox("Nhãn phân loại"), "ngọt");
    await waitFor(() => {
      expect(options).toHaveBeenCalledWith(
        "products",
        "tag_ids",
        { q: "ngọt", record: "5" },
        expect.any(AbortSignal),
      );
    });
    await waitFor(() => {
      expect(screen.getAllByRole("option").map((o) => o.textContent)).toEqual(["Ít ngọt"]);
    });

    await user.click(screen.getByRole("option", { name: "Ít ngọt" }));
    expect(onChange).toHaveBeenLastCalledWith(["1", "3"]);
    // Both picked pill labels stay readable even while filtered
    expect(screen.getByText("Bán chạy")).toBeTruthy();
    expect(screen.getAllByText("Ít ngọt").length).toBeGreaterThanOrEqual(1);
  });

  it("waits until Vietnamese IME composition ends before firing remote search", async () => {
    const { options } = setupRemote();
    const input = combobox("Nhãn phân loại");
    fireEvent.focus(input);
    await screen.findByRole("option", { name: "Bán chạy" });

    fireEvent.compositionStart(input);
    fireEvent.change(input, { target: { value: "ng" } });
    await new Promise((resolve) => setTimeout(resolve, 350));
    expect(options).toHaveBeenCalledTimes(1);

    fireEvent.change(input, { target: { value: "ngọt" } });
    fireEvent.compositionEnd(input);
    await waitFor(() => {
      expect(options).toHaveBeenCalledWith(
        "products",
        "tag_ids",
        { q: "ngọt", record: undefined },
        expect.any(AbortSignal),
      );
    });
  });

  it("sends action in _options params when rendered inside an action dialog", async () => {
    const { options } = setupRemote({ ctx: { recordKey: "5", actionName: "assign-tags" } });
    await waitFor(() => {
      expect(options).toHaveBeenCalledWith(
        "products",
        "tag_ids",
        { record: "5", action: "assign-tags" },
        expect.any(AbortSignal),
      );
    });
  });
});
