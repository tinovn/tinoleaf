// End-to-end form tests for `disabled_when`: dynamic locking/unlocking, preserved values, payload omission,
// baseline handling across saves, 422 display without focusing locked fields, and Tab skipping locked inputs.
import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { fixture, json, renderPanel, type Route } from "../test-utils/render-panel";

function conditionsRoutes(extra: Route[] = []): Route[] {
  const schemaRoute: Route = (req) => {
    if (req.url.pathname === "/admin/_schema" && req.url.searchParams.get("page") === "products/1/edit") {
      return json(fixture("page.shop-products-edit-conditions"));
    }
    if (req.method === "GET" && req.url.pathname === "/admin/_records/products/1") {
      return json(fixture("record.shop-product-json"));
    }
    return undefined;
  };
  return [schemaRoute, ...extra];
}

describe("disabled_when on FormPage", () => {
  it("locks and unlocks fields dynamically, preserves values when re-locked, and omits locked fields from PATCH", async () => {
    const user = userEvent.setup();
    const saveRoute: Route = (req) =>
      req.method === "PATCH" && req.url.pathname === "/admin/_records/products/1" ? json({ key: "1" }) : undefined;

    const { sent } = renderPanel("/admin/products/1/edit", conditionsRoutes([saveRoute]));

    const reason = (await screen.findByLabelText("Lý do ngừng bán")) as HTMLTextAreaElement;
    const salePrice = screen.getByRole("textbox", { name: "Giá khuyến mãi, đơn vị đồng" }) as HTMLInputElement;
    const onSale = screen.getByRole("switch", { name: "Đang khuyến mãi" });
    const status = screen.getByLabelText("Trạng thái") as HTMLSelectElement;

    // Initial record: status="active" (not_in ["archived", "hidden"]) and on_sale=false (eq false) => both locked.
    expect(reason.disabled).toBe(true);
    expect(salePrice.disabled).toBe(true);

    // Unlock sale_price by enabling on_sale, enter a value, then lock it again.
    await user.click(onSale);
    expect(salePrice.disabled).toBe(false);
    await user.type(salePrice, "250000");
    expect(salePrice.value).toBe("250.000");

    await user.click(onSale);
    expect(salePrice.disabled).toBe(true);
    // Value is preserved, never cleared.
    expect(salePrice.value).toBe("250.000");

    // Unlock discontinued_reason by choosing "archived", type a reason, then re-lock by choosing "active".
    await user.selectOptions(status, "archived");
    expect(reason.disabled).toBe(false);
    await user.type(reason, "Hết mùa dâu");
    expect(reason.value).toBe("Hết mùa dâu");

    await user.selectOptions(status, "active");
    expect(reason.disabled).toBe(true);
    expect(reason.value).toBe("Hết mùa dâu");

    // Change an enabled field and save: neither locked field is sent in the PATCH payload.
    const sku = screen.getByLabelText("Mã sản phẩm") as HTMLInputElement;
    await user.type(sku, "-V2");
    await user.click(screen.getByRole("button", { name: "Lưu" }));
    expect(await screen.findByText("Đã lưu thay đổi")).toBeTruthy();
    expect(sent("PATCH", "_records/products/1")[0]?.body).toEqual({ sku: "BK-0142-V2" });

    // Re-enabling on_sale still has the preserved value 250.000 and marks the form dirty to save it now.
    await user.click(onSale);
    expect(salePrice.disabled).toBe(false);
    expect(salePrice.value).toBe("250.000");
    expect(screen.getByText("Có thay đổi chưa lưu")).toBeTruthy();

    await user.click(screen.getByRole("button", { name: "Lưu" }));
    expect(sent("PATCH", "_records/products/1")[1]?.body).toEqual({ on_sale: true, sale_price: 250000 });
  });

  it("shows 422 errors on locked fields as usual without moving focus into a locked field", async () => {
    const user = userEvent.setup();
    const invalidRoute: Route = (req) =>
      req.method === "PATCH" && req.url.pathname === "/admin/_records/products/1"
        ? json(
            {
              message: "Validation failed.",
              errors: {
                discontinued_reason: ["Lý do ngừng bán không hợp lệ."],
                sku: ["Mã sản phẩm đã tồn tại."],
              },
            },
            422,
          )
        : undefined;

    renderPanel("/admin/products/1/edit", conditionsRoutes([invalidRoute]));

    const reason = (await screen.findByLabelText("Lý do ngừng bán")) as HTMLTextAreaElement;
    const sku = screen.getByLabelText("Mã sản phẩm") as HTMLInputElement;
    expect(reason.disabled).toBe(true);

    await user.click(screen.getByRole("button", { name: "Lưu" }));

    expect(await screen.findByText("Lý do ngừng bán không hợp lệ.")).toBeTruthy();
    expect(screen.getByText("Mã sản phẩm đã tồn tại.")).toBeTruthy();
    // Focus skips the locked `discontinued_reason` and lands on enabled `sku`.
    expect(document.activeElement).toBe(sku);
  });

  it("does not move focus into a locked field when only locked fields have 422 errors and skips locked fields on Tab", async () => {
    const user = userEvent.setup();
    const invalidLockedOnly: Route = (req) =>
      req.method === "PATCH" && req.url.pathname === "/admin/_records/products/1"
        ? json(
            {
              message: "Validation failed.",
              errors: {
                sale_price: ["Giá khuyến mãi bị khoá."],
              },
            },
            422,
          )
        : undefined;

    renderPanel("/admin/products/1/edit", conditionsRoutes([invalidLockedOnly]));

    const salePrice = (await screen.findByRole("textbox", { name: "Giá khuyến mãi, đơn vị đồng" })) as HTMLInputElement;
    const status = screen.getByLabelText("Trạng thái") as HTMLSelectElement;
    const reason = screen.getByLabelText("Lý do ngừng bán") as HTMLTextAreaElement;
    expect(reason.disabled).toBe(true);
    expect(salePrice.disabled).toBe(true);

    // Tabbing from `status` must skip the disabled `discontinued_reason`.
    status.focus();
    await user.tab();
    expect(document.activeElement).not.toBe(reason);

    // Submitting a 422 targeting only the locked field still renders the message without focusing it.
    await user.click(screen.getByRole("button", { name: "Lưu" }));
    expect(await screen.findByText("Giá khuyến mãi bị khoá.")).toBeTruthy();
    expect(document.activeElement).not.toBe(salePrice);
  });
});
