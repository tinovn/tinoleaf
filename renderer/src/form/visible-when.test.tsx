// Tests for schema v1.8 `visible_when` across all 4 scopes:
// 1. Chained dependency evaluation (`kind = "section"` hides `question_type`, which counts as null and hides `options`).
// 2. Hidden fields skip `required`, are not rendered, and are omitted from form & Repeater payloads.
// 3. Sections and fieldsets whose fields are all hidden are not rendered (no empty card or fieldset).
// 4. Scopes: main FormPage, Repeater item (siblings + item_key + lock_field), RelationFormDialog, and ActionDialog.
import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import type { Field, Page, RecordData } from "../schema";
import { fixture, json, renderPanel, type Route } from "../test-utils/render-panel";
import { resolveFieldStates } from "./field-condition";
import { payloadOf } from "./use-form-state";

describe("resolveFieldStates (chained visible_when + disabled_when)", () => {
  const fields: Field[] = [
    {
      type: "select",
      name: "kind",
      label: "Loại mục",
      options: [
        { value: "section", label: "Mục tiêu đề" },
        { value: "question", label: "Câu hỏi" },
      ],
    },
    {
      type: "select",
      name: "question_type",
      label: "Kiểu câu hỏi",
      required: true,
      visible_when: { field: "kind", op: "neq", value: "section" },
      options: [
        { value: "text", label: "Chữ ngắn" },
        { value: "choice", label: "Lựa chọn" },
      ],
    },
    {
      type: "tags",
      name: "options",
      label: "Các lựa chọn",
      required: true,
      visible_when: { field: "question_type", op: "eq", value: "choice" },
    },
    {
      type: "text",
      name: "fallback_note",
      label: "Ghi chú phụ",
      disabled_when: { field: "question_type", op: "blank" },
    },
  ];

  it("evaluates chained visible_when in dependency order and treats hidden fields as null", () => {
    // Even though `question_type` still holds "choice", `kind = "section"` hides `question_type`.
    // Because hidden fields count as null, `options` (`question_type == "choice"`) is also hidden,
    // and `fallback_note` (`disabled_when: question_type blank`) becomes disabled.
    const hiddenState = resolveFieldStates(fields, {
      kind: "section",
      question_type: "choice",
      options: ["A", "B"],
      fallback_note: "x",
    });
    expect(hiddenState.visible.has("kind")).toBe(true);
    expect(hiddenState.visible.has("question_type")).toBe(false);
    expect(hiddenState.visible.has("options")).toBe(false);
    expect(hiddenState.effectiveValues.question_type).toBeNull();
    expect(hiddenState.disabled.has("fallback_note")).toBe(true);

    // Switching `kind` back to "question" reveals `question_type` and cascades to reveal `options`.
    const shownState = resolveFieldStates(fields, {
      kind: "question",
      question_type: "choice",
      options: ["A", "B"],
      fallback_note: "x",
    });
    expect(shownState.visible.has("question_type")).toBe(true);
    expect(shownState.visible.has("options")).toBe(true);
    expect(shownState.disabled.has("fallback_note")).toBe(false);
  });

  it("omits hidden fields from create and edit payloads", () => {
    const values = {
      kind: "section",
      question_type: "choice",
      options: ["A"],
      fallback_note: "note",
    };
    expect(payloadOf(fields, values)).toEqual({ kind: "section" });

    const loaded = {
      kind: "question",
      question_type: "choice",
      options: ["A"],
      fallback_note: "note",
    };
    expect(payloadOf(fields, values, loaded)).toEqual({ kind: "section" });
  });
});

describe("visible_when across FormPage, Repeater items, RelationFormDialog, and ActionDialog", () => {
  it("hides chained fields, skips required, omits hidden keys on save, and hides empty section/fieldset on FormPage", async () => {
    const user = userEvent.setup();
    const base = fixture("page.shop-products-create") as Page;
    const page: Page = {
      ...base,
      form: {
        columns: 2,
        sections: [
          {
            title: "Cấu hình câu hỏi",
            fields: [],
            items: [
              {
                type: "select",
                name: "kind",
                label: "Loại mục",
                default: "section",
                options: [
                  { value: "section", label: "Mục tiêu đề" },
                  { value: "question", label: "Câu hỏi" },
                ],
              },
              {
                type: "fieldset",
                title: "Chi tiết câu hỏi",
                fields: [
                  {
                    type: "select",
                    name: "question_type",
                    label: "Kiểu câu hỏi",
                    required: true,
                    default: "choice",
                    visible_when: { field: "kind", op: "neq", value: "section" },
                    options: [
                      { value: "text", label: "Chữ ngắn" },
                      { value: "choice", label: "Lựa chọn" },
                    ],
                  },
                ],
              },
            ],
          },
          {
            title: "Danh sách lựa chọn",
            fields: [
              {
                type: "text",
                name: "options_note",
                label: "Ghi chú lựa chọn",
                required: true,
                visible_when: { field: "question_type", op: "eq", value: "choice" },
              },
            ],
          },
        ],
      },
    };

    const routes: Route[] = [
      (req) => {
        if (req.url.pathname === "/admin/_schema" && req.url.searchParams.get("page") === "products/create") {
          return json(page);
        }
        if (req.method === "POST" && req.url.pathname === "/admin/_records/products") {
          return json({ key: "99" }, 201);
        }
        return undefined;
      },
    ];

    const { sent } = renderPanel("/admin/products/create", routes);
    const kindSelect = (await screen.findByLabelText("Loại mục")) as HTMLSelectElement;

    // Initial kind = "section": chained fields hidden, empty fieldset & empty section not drawn.
    expect(screen.queryByLabelText("Kiểu câu hỏi")).toBeNull();
    expect(screen.queryByLabelText("Ghi chú lựa chọn")).toBeNull();
    expect(screen.queryByText("Chi tiết câu hỏi")).toBeNull();
    expect(screen.queryByRole("heading", { name: "Danh sách lựa chọn" })).toBeNull();

    // Switch to "question": fieldset & second section both appear because `question_type` defaults to "choice".
    await user.selectOptions(kindSelect, "question");
    expect(screen.getByLabelText("Kiểu câu hỏi")).toBeTruthy();
    expect(screen.getByText("Chi tiết câu hỏi")).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Danh sách lựa chọn" })).toBeTruthy();
    const optionsNote = screen.getByLabelText("Ghi chú lựa chọn");
    await user.type(optionsNote, "Chọn một");

    // Switch back to "section": hidden required fields no longer block submission and are omitted from body.
    await user.selectOptions(kindSelect, "section");
    expect(screen.queryByLabelText("Kiểu câu hỏi")).toBeNull();
    expect(screen.queryByLabelText("Ghi chú lựa chọn")).toBeNull();

    await user.click(screen.getByRole("button", { name: "Tạo sản phẩm" }));
    expect(await screen.findByText("Đã tạo sản phẩm")).toBeTruthy();
    expect(sent("POST", "_records/products")[0]?.body).toEqual({ kind: "section" });
  });

  it("evaluates visible_when inside Repeater items using sibling fields, item_key, and lock_field", async () => {
    const user = userEvent.setup();
    const editPage = fixture("page.shop-products-edit-option-groups") as Page;
    const record = fixture("record.shop-product-option-groups") as RecordData;

    const routes: Route[] = [
      (req) => {
        if (req.url.pathname === "/admin/_schema" && req.url.searchParams.get("page") === "products/1/edit") {
          return json(editPage);
        }
        if (req.method === "GET" && req.url.pathname === "/admin/_records/products/1") {
          return json(record);
        }
        if (req.method === "PATCH" && req.url.pathname === "/admin/_records/products/1") {
          return json({ key: "1" });
        }
        return undefined;
      },
    ];

    const { sent } = renderPanel("/admin/products/1/edit", routes);
    await screen.findByText("Màu kem phủ");

    // Item 2 ("Màu kem phủ") has display = "swatch", so "Ghi chú ô màu" is visible and "Giá trị lựa chọn" is hidden.
    expect(screen.getAllByLabelText("Ghi chú ô màu")).toHaveLength(1);

    // Change item 2's display from "swatch" to "buttons": "Ghi chú ô màu" hides and "Giá trị lựa chọn" appears.
    const displaySelects = screen.getAllByLabelText("Kiểu hiển thị") as HTMLSelectElement[];
    await user.selectOptions(displaySelects[1]!, "buttons");
    expect(screen.queryByLabelText("Ghi chú ô màu")).toBeNull();

    // Add a value to item 2 so min_items=1 passes, then save and confirm hidden `swatch_note` is omitted from item 2.
    const addValueBtns = screen.getAllByRole("button", { name: "Thêm giá trị" });
    await user.click(addValueBtns[1]!);
    const labelInputs = screen.getAllByLabelText("Nhãn");
    await user.type(labelInputs[2]!, "Kem dâu");

    await user.click(screen.getByRole("button", { name: "Lưu" }));
    expect(await screen.findByText("Đã lưu thay đổi")).toBeTruthy();

    const patchBody = sent("PATCH", "_records/products/1")[0]?.body as {
      option_groups?: Array<Record<string, unknown>>;
    };
    expect(patchBody.option_groups?.[1]).toEqual({
      code: "frosting",
      name: "Màu kem phủ",
      display: "buttons",
      values: [{ label: "Kem dâu" }],
    });
    expect("swatch_note" in (patchBody.option_groups?.[1] ?? {})).toBe(false);
  });

  it("applies visible_when inside RelationFormDialog and omits hidden fields on create", async () => {
    const user = userEvent.setup();
    const base = fixture("page.shop-customer-relations") as Page;
    const rel = base.relations![0]!;
    const page: Page = {
      ...base,
      relations: [
        {
          ...rel,
          form: {
            columns: 1,
            sections: [
              {
                fields: [
                  {
                    type: "select",
                    name: "delivery_mode",
                    label: "Cách giao",
                    default: "pickup",
                    options: [
                      { value: "pickup", label: "Nhận tại tiệm" },
                      { value: "ship", label: "Giao tận nơi" },
                    ],
                  },
                  {
                    type: "text",
                    name: "address",
                    label: "Địa chỉ giao",
                    required: true,
                    visible_when: { field: "delivery_mode", op: "eq", value: "ship" },
                  },
                ],
              },
            ],
          },
        },
      ],
    };

    const routes: Route[] = [
      (req) => {
        if (req.url.pathname === "/admin/_schema" && req.url.searchParams.get("page") === "customers/1/edit") {
          return json(page);
        }
        if (req.method === "GET" && req.url.pathname === "/admin/_records/customers/1") {
          return json({ key: "1", data: { name: "Lan" }, can: { update: true, delete: false } });
        }
        if (req.method === "GET" && req.url.pathname.includes("/_relations/customers/1/orders/_rows")) {
          return json({ current_page: 1, data: [], from: null, to: null, last_page: 1, per_page: 10, total: 0 });
        }
        if (req.method === "POST" && req.url.pathname === "/admin/_relations/customers/1/orders/_records") {
          return json({ key: "10" }, 201);
        }
        return undefined;
      },
    ];

    const { sent } = renderPanel("/admin/customers/1/edit", routes);
    const createButtons = await screen.findAllByRole("button", { name: "Tạo đơn hàng" });
    await user.click(createButtons[0]!);

    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).queryByLabelText("Địa chỉ giao")).toBeNull();

    // Switching to "ship" reveals required address; switching back hides it so submit succeeds without address.
    const modeSelect = within(dialog).getByLabelText("Cách giao");
    await user.selectOptions(modeSelect, "ship");
    expect(within(dialog).getByLabelText("Địa chỉ giao")).toBeTruthy();

    await user.selectOptions(modeSelect, "pickup");
    expect(within(dialog).queryByLabelText("Địa chỉ giao")).toBeNull();

    await user.click(within(dialog).getByRole("button", { name: "Tạo đơn hàng" }));
    expect(await screen.findByText("Đã tạo đơn hàng")).toBeTruthy();
    expect(sent("POST", "_relations/customers/1/orders/_records")[0]?.body).toEqual({
      delivery_mode: "pickup",
    });
  });

  it("applies visible_when inside ActionDialog, skips required when hidden, and omits hidden keys", async () => {
    const user = userEvent.setup();
    const base = fixture("page.shop-orders-actions") as Page;
    const page: Page = {
      ...base,
      table: {
        ...base.table!,
        header_actions: [
          {
            type: "custom",
            name: "notify_buyers",
            label: "Gửi thông báo",
            fields: [
              {
                type: "select",
                name: "channel",
                label: "Kênh gửi",
                default: "in_app",
                options: [
                  { value: "in_app", label: "Trong ứng dụng" },
                  { value: "email", label: "Email" },
                ],
              },
              {
                type: "text",
                name: "subject",
                label: "Tiêu đề thư",
                required: true,
                visible_when: { field: "channel", op: "eq", value: "email" },
              },
            ],
          },
        ],
      },
    };

    const routes: Route[] = [
      (req) => {
        if (req.url.pathname === "/admin/_schema" && req.url.searchParams.get("page") === "orders") {
          return json(page);
        }
        if (req.url.pathname === "/admin/_rows/orders") {
          return json(fixture("rows.shop-orders"));
        }
        if (req.method === "POST" && req.url.pathname === "/admin/_action/orders/notify_buyers") {
          return json({ notification: { status: "success", title: "Đã gửi thông báo" } });
        }
        return undefined;
      },
    ];

    const { sent } = renderPanel("/admin/orders", routes);
    await user.click(await screen.findByRole("button", { name: "Gửi thông báo" }));

    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).queryByLabelText("Tiêu đề thư")).toBeNull();

    await user.selectOptions(within(dialog).getByLabelText("Kênh gửi"), "email");
    expect(within(dialog).getByLabelText("Tiêu đề thư")).toBeTruthy();

    await user.selectOptions(within(dialog).getByLabelText("Kênh gửi"), "in_app");
    expect(within(dialog).queryByLabelText("Tiêu đề thư")).toBeNull();

    await user.click(within(dialog).getByRole("button", { name: "Gửi thông báo" }));
    expect(await screen.findByText("Đã gửi thông báo")).toBeTruthy();
    expect(sent("POST", "_action/orders/notify_buyers")[0]?.body).toEqual({
      data: { channel: "in_app" },
    });
  });
});
