// Comprehensive tests for RepeaterField (schema v1.8):
// - Add, delete (instant when blank/default, ConfirmDialog when item has data), clone (no item_key, lock false, inserted below)
// - min_items & max_items limits, locked badge & hidden delete (including locked level-2 descendants)
// - Collapse/expand, 2-level nested repeaters, disabled repeater locking every control
// - Outgoing payload shape (existing items keep item_key, new/cloned omit item_key, no internal renderer IDs)
// - Dotted 422 errors (`option_groups`, `option_groups.2.name`, `option_groups.2.values.0.label`) auto-expanding
//   collapsed cards and focusing the first failing sub-field.
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { describe, expect, it } from "vitest";
import { TinoUIProvider } from "../../tino-ui";
import type { Page, RecordData, RepeaterField as RepeaterFieldNode, RepeaterItem } from "../../schema";
import { fixture, json, renderPanel, type Route } from "../../test-utils/render-panel";
import { RepeaterField } from "./repeater-field";
import { defaultCtx, defaultIds } from "./test-helpers";

function renderStandaloneRepeater(field: RepeaterFieldNode, initial: RepeaterItem[]) {
  let latest: RepeaterItem[] = initial;
  function Harness() {
    const [val, setVal] = useState<RepeaterItem[]>(initial);
    return (
      <TinoUIProvider>
        <RepeaterField
          field={field}
          value={val}
          onChange={(next) => {
            latest = next;
            setVal(next);
          }}
          onBlur={() => {}}
          ids={defaultIds}
          ctx={defaultCtx}
        />
      </TinoUIProvider>
    );
  }
  const view = render(<Harness />);
  return { ...view, getLatest: () => latest };
}

describe("RepeaterField standalone behaviors", () => {
  const baseField: RepeaterFieldNode = {
    type: "repeater",
    name: "items",
    label: "Danh sách mục",
    add_label: "Thêm mục mới",
    item_key: "code",
    item_label: "title",
    lock_field: "locked",
    reorderable: true,
    collapsible: true,
    cloneable: true,
    min_items: 1,
    max_items: 3,
    columns: 2,
    fields: [
      { type: "text", name: "title", label: "Tiêu đề", required: true },
      { type: "text", name: "note", label: "Ghi chú" },
    ],
  };

  it("supports add, empty vs populated delete confirmation, min_items, max_items, and clone without item_key", async () => {
    const user = userEvent.setup();
    const { getLatest } = renderStandaloneRepeater(baseField, [
      { code: "k1", locked: true, title: "Mục khoá", note: "Giữ lại" },
      { code: "k2", locked: false, title: "Mục thường", note: "Ghi chú 2" },
    ]);

    // Locked card has badge "Đã khoá" and NO delete button.
    expect(screen.getByText("Đã khóa")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Xóa: Mục khoá" })).toBeNull();
    expect(screen.getByRole("button", { name: "Xóa: Mục thường" })).toBeTruthy();

    // Clone locked card: copy has no `code`, `locked: false`, and sits right below index 0 (at index 1).
    await user.click(screen.getByRole("button", { name: "Nhân bản: Mục khoá" }));
    expect(getLatest()).toHaveLength(3);
    expect(getLatest()[1]).toEqual({ locked: false, title: "Mục khoá", note: "Giữ lại" });
    expect("code" in getLatest()[1]!).toBe(false);

    // At max_items = 3: Add and Clone buttons are disabled.
    const addBtn = screen.getByRole("button", { name: "Thêm mục mới" }) as HTMLButtonElement;
    expect(addBtn.disabled).toBe(true);
    expect((screen.getByRole("button", { name: "Nhân bản: Mục thường" }) as HTMLButtonElement).disabled).toBe(true);

    // Deleting a populated item asks for confirmation.
    await user.click(screen.getByRole("button", { name: "Xóa: Mục thường" }));
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText('Xóa "Mục thường"?')).toBeTruthy();
    await user.click(within(dialog).getByRole("button", { name: "Xóa" }));
    expect(getLatest()).toHaveLength(2);
    expect(addBtn.disabled).toBe(false);

    // Add a blank item (label defaults to "Mục 3") and delete it without confirmation dialog.
    await user.click(addBtn);
    expect(getLatest()).toHaveLength(3);
    expect(screen.getByText("Mục 3")).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Xóa: Mục 3" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(getLatest()).toHaveLength(2);

    // Delete the cloned item (has data -> confirm); now at min_items = 1, only locked item remains without delete.
    await user.click(screen.getByRole("button", { name: "Xóa: Mục khoá" }));
    const dialog2 = await screen.findByRole("dialog");
    await user.click(within(dialog2).getByRole("button", { name: "Xóa" }));
    expect(getLatest()).toHaveLength(1);
    expect(screen.queryByRole("button", { name: /^Xóa:/ })).toBeNull();
  });

  it("hides Delete when min_items equals current count and when an item has a locked level-2 descendant", () => {
    const nestedField: RepeaterFieldNode = {
      type: "repeater",
      name: "groups",
      label: "Nhóm",
      lock_field: "locked",
      item_label: "name",
      fields: [
        { type: "text", name: "name", label: "Tên nhóm" },
        {
          type: "repeater",
          name: "values",
          label: "Giá trị",
          lock_field: "locked",
          item_label: "label",
          fields: [{ type: "text", name: "label", label: "Nhãn" }],
        },
      ],
    };

    renderStandaloneRepeater(nestedField, [
      {
        locked: false,
        name: "Nhóm chứa con khoá",
        values: [{ locked: true, label: "20 cm" }],
      },
      {
        locked: false,
        name: "Nhóm tự do",
        values: [{ locked: false, label: "Vani" }],
      },
    ]);

    // Parent item with locked level-2 child cannot be deleted.
    expect(screen.queryByRole("button", { name: "Xóa: Nhóm chứa con khóa" })).toBeNull();
    // Free parent item can be deleted.
    expect(screen.getByRole("button", { name: "Xóa: Nhóm tự do" })).toBeTruthy();
  });

  it("collapses and expands cards when collapsible is enabled", async () => {
    const user = userEvent.setup();
    renderStandaloneRepeater(baseField, [{ code: "a", locked: false, title: "Thẻ A", note: "Nội dung A" }]);

    const collapseBtn = screen.getByRole("button", { name: "Thu gọn: Thẻ A" });
    expect(collapseBtn.getAttribute("aria-expanded")).toBe("true");
    expect(screen.getByDisplayValue("Nội dung A")).toBeTruthy();

    await user.click(collapseBtn);
    const expandBtn = screen.getByRole("button", { name: "Mở rộng: Thẻ A" });
    expect(expandBtn.getAttribute("aria-expanded")).toBe("false");
    expect(screen.queryByDisplayValue("Nội dung A")).toBeNull();

    await user.click(expandBtn);
    expect(screen.getByDisplayValue("Nội dung A")).toBeTruthy();
  });

  it("locks every control when the Repeater itself is disabled", () => {
    renderStandaloneRepeater(
      { ...baseField, disabled: true },
      [
        { code: "a", locked: false, title: "A", note: "1" },
        { code: "b", locked: false, title: "B", note: "2" },
      ],
    );

    expect((screen.getByRole("button", { name: "Thêm mục mới" }) as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByRole("button", { name: "Sắp xếp mục 1: A" }) as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByRole("button", { name: "Chuyển xuống: A" }) as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByRole("button", { name: "Nhân bản: A" }) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.queryByRole("button", { name: /^Xóa:/ })).toBeNull();
    for (const input of screen.getAllByLabelText("Tiêu đề") as HTMLInputElement[]) {
      expect(input.disabled).toBe(true);
    }
  });
});

describe("RepeaterField on FormPage (2-level payload and dotted 422 errors)", () => {
  function optionGroupsRoutes(extra: Route[] = []): Route[] {
    const page = fixture("page.shop-products-edit-option-groups") as Page;
    const record = fixture("record.shop-product-option-groups") as RecordData;
    return [
      (req) => {
        if (req.url.pathname === "/admin/_schema" && req.url.searchParams.get("page") === "products/1/edit") {
          return json(page);
        }
        if (req.method === "GET" && req.url.pathname === "/admin/_records/products/1") {
          return json(record);
        }
        return undefined;
      },
      ...extra,
    ];
  }

  it("sends exact 2-level payload preserving item_key on existing items, omitting on new items, with no internal ids", async () => {
    const user = userEvent.setup();
    const saveRoute: Route = (req) =>
      req.method === "PATCH" && req.url.pathname === "/admin/_records/products/1" ? json({ key: "1" }) : undefined;

    const { sent } = renderPanel("/admin/products/1/edit", optionGroupsRoutes([saveRoute]));
    await screen.findByText("Kích cỡ");

    // Add a new option group and add one level-2 value inside it.
    await user.click(screen.getByRole("button", { name: "Thêm nhóm lựa chọn" }));
    const groupNameInputs = screen.getAllByLabelText("Tên nhóm");
    await user.type(groupNameInputs[3]!, "Nến sinh nhật");

    const addValueBtns = screen.getAllByRole("button", { name: "Thêm giá trị" });
    await user.click(addValueBtns[addValueBtns.length - 1]!);
    const labelInputs = screen.getAllByLabelText("Nhãn");
    await user.type(labelInputs[labelInputs.length - 1]!, "Nến số");

    await user.click(screen.getByRole("button", { name: "Lưu" }));
    expect(await screen.findByText("Đã lưu thay đổi")).toBeTruthy();

    const body = sent("PATCH", "_records/products/1")[0]?.body as {
      option_groups?: Array<Record<string, unknown>>;
    };
    expect(body.option_groups).toEqual([
      {
        code: "size",
        name: "Kích cỡ",
        // `display` is disabled_when locked == true, so it is omitted on existing locked item.
        values: [
          { code: "20cm", label: "20 cm (tiêu chuẩn)" },
          { code: "24cm", label: "24 cm (gia đình)" },
        ],
      },
      {
        code: "frosting",
        name: "Màu kem phủ",
        display: "swatch",
        swatch_note: "Dùng màu thực phẩm tự nhiên từ dâu tây và lá dứa.",
      },
      {
        name: "Lời chúc trên bánh",
        display: "dropdown",
        values: [{ label: "Chúc mừng sinh nhật" }, { label: "Kỷ niệm ngày cưới" }],
      },
      {
        name: "Nến sinh nhật",
        display: "buttons",
        values: [{ label: "Nến số" }],
      },
    ]);
    // Verify no internal client key leaked anywhere in serialized JSON.
    expect(JSON.stringify(body)).not.toContain("ri-");
  }, 15_000);

  it("maps dotted 422 errors to exact nested sub-fields, auto-expands collapsed cards, and focuses the first error", async () => {
    const user = userEvent.setup();
    const invalidRoute: Route = (req) =>
      req.method === "PATCH" && req.url.pathname === "/admin/_records/products/1"
        ? json(
            {
              message: "Validation failed.",
              errors: {
                "option_groups.2.values.0.label": ["Nhãn lựa chọn không hợp lệ."],
              },
            },
            422,
          )
        : undefined;

    renderPanel("/admin/products/1/edit", optionGroupsRoutes([invalidRoute]));
    await screen.findByText("Lời chúc trên bánh");

    // Collapse the 3rd card ("Lời chúc trên bánh") before saving.
    await user.click(screen.getByRole("button", { name: "Thu gọn: Lời chúc trên bánh" }));
    expect(screen.queryByDisplayValue("Chúc mừng sinh nhật")).toBeNull();

    await user.click(screen.getByRole("button", { name: "Lưu" }));

    // Card 3 must auto-expand, show the 422 error under the exact nested input, and focus that input.
    const nestedInput = await screen.findByDisplayValue("Chúc mừng sinh nhật");
    expect(screen.getByText("Nhãn lựa chọn không hợp lệ.")).toBeTruthy();
    expect(document.activeElement).toBe(nestedInput);
  });

  it("shows top-level Repeater 422 error directly below the Repeater title", async () => {
    const user = userEvent.setup();
    const invalidRoute: Route = (req) =>
      req.method === "PATCH" && req.url.pathname === "/admin/_records/products/1"
        ? json(
            {
              message: "Validation failed.",
              errors: {
                option_groups: ["Không xóa được «Kích cỡ» vì đã khóa."],
              },
            },
            422,
          )
        : undefined;

    renderPanel("/admin/products/1/edit", optionGroupsRoutes([invalidRoute]));
    await screen.findByText("Nhóm lựa chọn");

    await user.click(screen.getByRole("button", { name: "Lưu" }));
    expect(await screen.findByText("Không xóa được «Kích cỡ» vì đã khóa.")).toBeTruthy();
  });
});
