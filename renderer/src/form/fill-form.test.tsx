// Tests for schema v1.8 `ActionResult.fill_form`:
// - Applied ONLY when triggered from the Edit page header of the open record
// - Keeps valid form field keys, drops unknown keys and wrong-shape values
// - Marks form dirty without auto-saving, shows action notification, and renders Undo ("Hoàn tác") in SaveBar
// - Undo restores exact previous state; Undo disappears when the user edits further or saves
// - Ignored on ViewPage and ListPage (toast still shown, no crash or form mutation).
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import type { ActionResult, Page, RecordData } from "../schema";
import { fixture, json, renderPanel, type Route } from "../test-utils/render-panel";

function editPageWithFillAction(): Page {
  const base = fixture("page.shop-products-edit-option-groups") as Page;
  return {
    ...base,
    actions: [
      {
        type: "custom",
        name: "suggest_options",
        label: "Điền gợi ý",
      },
    ],
  };
}

describe("ActionResult.fill_form", () => {
  it("applies valid form keys on Edit page header, ignores unknown/wrong-shape keys, never auto-saves, and supports one-step Undo", async () => {
    const user = userEvent.setup();
    const record = fixture("record.shop-product-option-groups") as RecordData;
    const fillFixture = fixture("action-result.shop-fill-form") as ActionResult;
    // Mix valid form keys (`name`, `option_groups`), an unknown key (`description` is not on this form),
    // and a wrong-shape key (`sku` expects string, receives number 12345).
    const actionResponse: ActionResult = {
      ...fillFixture,
      fill_form: {
        ...fillFixture.fill_form,
        name: "Bánh kem gợi ý",
        sku: 12345,
        unknown_extra: "ignored",
      },
    };

    const routes: Route[] = [
      (req) => {
        if (req.url.pathname === "/admin/_schema" && req.url.searchParams.get("page") === "products/1/edit") {
          return json(editPageWithFillAction());
        }
        if (req.method === "GET" && req.url.pathname === "/admin/_records/products/1") {
          return json(record);
        }
        if (req.method === "POST" && req.url.pathname === "/admin/_action/products/suggest_options") {
          return json(actionResponse);
        }
        if (req.method === "PATCH" && req.url.pathname === "/admin/_records/products/1") {
          return json({ key: "1" });
        }
        return undefined;
      },
    ];

    const { sent } = renderPanel("/admin/products/1/edit", routes);
    const nameInput = (await screen.findByLabelText("Tên sản phẩm")) as HTMLInputElement;
    const skuInput = screen.getByLabelText("Mã sản phẩm") as HTMLInputElement;
    expect(nameInput.value).toBe("Bánh kem dâu 20 cm");
    expect(skuInput.value).toBe("BK-0142");
    expect(screen.queryByRole("button", { name: "Hoàn tác" })).toBeNull();

    // Run header custom action returning `fill_form`.
    await user.click(screen.getByRole("button", { name: "Điền gợi ý" }));

    // Action notification is shown, valid fields filled, wrong-shape `sku` kept intact, no PATCH auto-saved.
    expect(await screen.findByText("Đã điền gợi ý sản phẩm")).toBeTruthy();
    expect(nameInput.value).toBe("Bánh kem gợi ý");
    expect(skuInput.value).toBe("BK-0142");
    expect(screen.getByText("Hương vị cốt bánh")).toBeTruthy();
    expect(screen.getByText("Có thay đổi chưa lưu")).toBeTruthy();
    expect(sent("PATCH", "_records/products/1")).toHaveLength(0);

    // Clicking Undo restores the exact state before `fill_form` and removes the Undo button.
    const undoBtn = screen.getByRole("button", { name: "Hoàn tác" });
    await user.click(undoBtn);
    expect(nameInput.value).toBe("Bánh kem dâu 20 cm");
    expect(screen.queryByText("Hương vị cốt bánh")).toBeNull();
    expect(screen.getByText("Màu kem phủ")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Hoàn tác" })).toBeNull();

    // Trigger again, then type into a field -> Undo button disappears on further user edit.
    await user.click(screen.getByRole("button", { name: "Điền gợi ý" }));
    expect(await screen.findByRole("button", { name: "Hoàn tác" })).toBeTruthy();
    await user.type(nameInput, " mới");
    expect(screen.queryByRole("button", { name: "Hoàn tác" })).toBeNull();

    // Trigger again, then save -> PATCH sends filled values and Undo disappears.
    await user.click(screen.getByRole("button", { name: "Điền gợi ý" }));
    expect(await screen.findByRole("button", { name: "Hoàn tác" })).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Lưu" }));
    expect(await screen.findByText("Đã lưu thay đổi")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Hoàn tác" })).toBeNull();
    expect(sent("PATCH", "_records/products/1")).toHaveLength(1);
    const patchBody = sent("PATCH", "_records/products/1")[0]?.body as Record<string, unknown>;
    expect(patchBody.name).toBe("Bánh kem gợi ý");
    expect("unknown_extra" in patchBody).toBe(false);
    expect("description" in patchBody).toBe(false);
  }, 15_000);

  it("ignores fill_form on ViewPage and ListPage while still showing the action notification", async () => {
    const user = userEvent.setup();
    const fillFixture = fixture("action-result.shop-fill-form") as ActionResult;

    // 1. ViewPage: header custom action returns fill_form -> shows notification, no Undo or form state.
    const viewPage = fixture("page.shop-order-view") as Page;
    const viewWithAction: Page = {
      ...viewPage,
      actions: [{ type: "custom", name: "suggest", label: "Điền gợi ý" }],
    };
    const rView = renderPanel("/admin/orders/1", [
      (req) => {
        if (req.url.pathname === "/admin/_schema" && req.url.searchParams.get("page") === "orders/1") {
          return json(viewWithAction);
        }
        if (req.url.pathname === "/admin/_infolist/orders/1") {
          return json(fixture("infolist-record.shop-order"));
        }
        if (req.method === "POST" && req.url.pathname === "/admin/_action/orders/suggest") {
          return json(fillFixture);
        }
        return undefined;
      },
    ]);
    await user.click(await screen.findByRole("button", { name: "Điền gợi ý" }));
    expect(await screen.findByText("Đã điền gợi ý sản phẩm")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Hoàn tác" })).toBeNull();
    rView.unmount();

    // 2. ListPage: row custom action returns fill_form -> shows notification, ignored cleanly.
    const listPage = fixture("page.shop-orders-actions") as Page;
    const listWithAction: Page = {
      ...listPage,
      table: {
        ...listPage.table!,
        header_actions: [{ type: "custom", name: "suggest", label: "Điền gợi ý" }],
      },
    };
    const rList = renderPanel("/admin/orders", [
      (req) => {
        if (req.url.pathname === "/admin/_schema" && req.url.searchParams.get("page") === "orders") {
          return json(listWithAction);
        }
        if (req.url.pathname === "/admin/_rows/orders") {
          return json(fixture("rows.shop-orders"));
        }
        if (req.method === "POST" && req.url.pathname === "/admin/_action/orders/suggest") {
          return json(fillFixture);
        }
        return undefined;
      },
    ]);
    await user.click(await screen.findByRole("button", { name: "Điền gợi ý" }));
    await waitFor(() => {
      expect(screen.getByText("Đã điền gợi ý sản phẩm")).toBeTruthy();
    });
    expect(screen.queryByRole("button", { name: "Hoàn tác" })).toBeNull();
    rList.unmount();
  });
});
