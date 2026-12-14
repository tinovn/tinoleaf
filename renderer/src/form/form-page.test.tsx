// Create and edit pages through the whole app: browser rules, payload, 422 on the right fields, refreshed session,
// 403, and delete with confirmation.
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { fixture, json, renderPanel, type Route } from "../test-utils/render-panel";

// A create form of fields drawn by the engine's own components (text, money) plus defaults that are not touched.
const createPage: Route = (req) => {
  if (req.url.pathname !== "/admin/_schema" || req.url.searchParams.get("page") !== "products/create") return;
  const page = fixture("page.shop-products-create") as Record<string, unknown>;
  page.form = {
    sections: [
      {
        title: "Thông tin",
        fields: [
          { type: "text", name: "name", label: "Tên sản phẩm", required: true, max_length: 10 },
          { type: "text", name: "sku", label: "Mã sản phẩm", mono: true },
          { type: "money", name: "price", label: "Giá bán", currency: "VND", required: true, min: 0 },
        ],
      },
      { title: "Hiển thị", aside: true, fields: [{ type: "toggle", name: "visible", label: "Hiện", default: true }] },
    ],
  };
  return json(page);
};

const field = (name: string) => screen.getByRole("textbox", { name });

describe("create page", () => {
  it("submitting with errors sends nothing, shows them and focuses the first", async () => {
    const user = userEvent.setup();
    const { sent } = renderPanel("/admin/products/create", [createPage]);
    await user.click(await screen.findByRole("button", { name: "Tạo sản phẩm" }));
    expect(screen.getByRole("alert").textContent).toContain("Chưa lưu được");
    expect(field("Tên sản phẩm").getAttribute("aria-invalid")).toBe("true");
    expect(document.activeElement).toBe(field("Tên sản phẩm"));
    expect(field("Giá bán, đơn vị đồng").getAttribute("aria-invalid")).toBe("true");
    expect(screen.getAllByText("Ô này không được để trống.")).toHaveLength(2);
    expect(sent("POST", "_records/products")).toHaveLength(0);
  });

  it("a rule error shows when the field is left, and links to the field", async () => {
    const user = userEvent.setup();
    renderPanel("/admin/products/create", [createPage]);
    const name = await screen.findByRole("textbox", { name: "Tên sản phẩm" });
    await user.click(name);
    await user.tab();
    const error = screen.getByText("Ô này không được để trống.");
    expect(name.getAttribute("aria-describedby")).toContain(error.id);
  });

  it("creates with only the form's fields, then opens the new record with a notification", async () => {
    const user = userEvent.setup();
    const created: Route = (req) =>
      req.method === "POST" && req.url.pathname === "/admin/_records/products" ? json({ key: "25" }, 201) : undefined;
    const { sent, router } = renderPanel("/admin/products/create", [createPage, created]);
    await user.type(await screen.findByRole("textbox", { name: "Tên sản phẩm" }), "Bánh mì");
    await user.type(field("Giá bán, đơn vị đồng"), "25000");
    expect(field("Giá bán, đơn vị đồng")).toHaveProperty("value", "25.000");
    await user.click(screen.getByRole("button", { name: "Tạo sản phẩm" }));
    await waitFor(() => expect(router.current()).toBe("/admin/products/25/edit"));
    expect(sent("POST", "_records/products")[0]?.body).toEqual({
      name: "Bánh mì",
      sku: null,
      price: 25000,
      visible: true,
    });
    expect(await screen.findByText("Đã tạo sản phẩm")).toBeTruthy();
  });
});

const FORM_KEYS = [
  "name",
  "sku",
  "category_id",
  "description",
  "price",
  "compare_at_price",
  "stock",
  "visible",
  "published_at",
];

const answer =
  (method: string, path: string, res: () => Response): Route =>
  (req) =>
    req.method === method && req.url.pathname === `/admin/${path}` ? res() : undefined;

describe("edit page", () => {
  it("loads the record, saves with PATCH and stays", async () => {
    const user = userEvent.setup();
    const saved = answer("PATCH", "_records/products/1", () => json({ key: "1" }));
    const { sent, router } = renderPanel("/admin/products/1/edit", [saved]);
    const name = await screen.findByDisplayValue("Bánh kem dâu 20 cm");
    await user.clear(name);
    await user.type(name, "Bánh kem dâu 22 cm");
    expect(screen.getByText("Có thay đổi chưa lưu")).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Lưu" }));
    expect(await screen.findByText("Đã lưu thay đổi")).toBeTruthy();
    const body = sent("PATCH", "_records/products/1")[0]?.body as Record<string, unknown>;
    expect(Object.keys(body).sort()).toEqual([...FORM_KEYS].sort());
    expect(body).toMatchObject({ name: "Bánh kem dâu 22 cm", category_id: "3", price: 390000 });
    expect(router.current()).toBe("/admin/products/1/edit");
    expect(screen.queryByText("Có thay đổi chưa lưu")).toBeNull();
  });

  it("422 errors land on their fields, the first gets focus, editing clears it", async () => {
    const user = userEvent.setup();
    const invalid = answer("PATCH", "_records/products/1", () => json(fixture("validation-error.product"), 422));
    renderPanel("/admin/products/1/edit", [invalid]);
    await screen.findByDisplayValue("Bánh kem dâu 20 cm");
    await user.click(screen.getByRole("button", { name: "Lưu" }));
    const nameError = await screen.findByText("Tên sản phẩm tối đa 120 ký tự.");
    expect(screen.getByText("Mã sản phẩm đã có.")).toBeTruthy();
    const name = field("Tên sản phẩm");
    expect(name.getAttribute("aria-invalid")).toBe("true");
    expect(name.getAttribute("aria-describedby")).toContain(nameError.id);
    expect(document.activeElement).toBe(name);
    // The server's overall `message` is never shown (http-contract.md §6).
    expect(screen.queryByText(/and 1 more error/)).toBeNull();
    await user.type(name, "x");
    expect(screen.queryByText("Tên sản phẩm tối đa 120 ký tự.")).toBeNull();
    expect(screen.getByText("Mã sản phẩm đã có.")).toBeTruthy();
  });

  it("a refreshed session keeps what was typed and does not send again", async () => {
    const user = userEvent.setup();
    const csrf = answer("PATCH", "_records/products/1", () =>
      json(fixture("error.csrf"), 403, { "X-CSRF-Error": "token-mismatch" }),
    );
    const { sent } = renderPanel("/admin/products/1/edit", [csrf]);
    const name = await screen.findByDisplayValue("Bánh kem dâu 20 cm");
    await user.type(name, " mới");
    await user.click(screen.getByRole("button", { name: "Lưu" }));
    expect((await screen.findByRole("alert")).textContent).toContain("Phiên đăng nhập vừa được làm mới");
    expect(name).toHaveProperty("value", "Bánh kem dâu 20 cm mới");
    expect(sent("PATCH", "_records/products/1")).toHaveLength(1);
  });

  it("403 on save says so and keeps what was typed", async () => {
    const user = userEvent.setup();
    const forbidden = answer("PATCH", "_records/products/1", () => json({ message: "This action is unauthorized." }, 403));
    renderPanel("/admin/products/1/edit", [forbidden]);
    const name = await screen.findByDisplayValue("Bánh kem dâu 20 cm");
    await user.type(name, "!");
    await user.click(screen.getByRole("button", { name: "Lưu" }));
    expect((await screen.findByRole("alert")).textContent).toContain("không được lưu thay đổi này");
    expect(screen.queryByText("This action is unauthorized.")).toBeNull();
    expect(name).toHaveProperty("value", "Bánh kem dâu 20 cm!");
  });

  it("no delete button when the record may not be deleted", async () => {
    renderPanel("/admin/products/1/edit");
    await screen.findByDisplayValue("Bánh kem dâu 20 cm");
    expect(screen.queryByRole("button", { name: "Xoá" })).toBeNull();
  });

  it("delete asks first: cancel calls nothing and gives focus back; confirm deletes and opens the list", async () => {
    const user = userEvent.setup();
    const deletable: Route = (req) => {
      if (req.url.pathname === "/admin/_schema") {
        const page = fixture("page.shop-products-edit") as { page: { can: { delete: boolean } } };
        page.page.can.delete = true;
        return json(page);
      }
      if (req.url.pathname === "/admin/_records/products/1" && req.method === "GET") {
        const record = fixture("record.shop-product") as { can: { delete: boolean } };
        record.can.delete = true;
        return json(record);
      }
      if (req.method === "DELETE") return new Response(null, { status: 204 });
      return undefined;
    };
    const { sent, router } = renderPanel("/admin/products/1/edit", [deletable]);
    const open = await screen.findByRole("button", { name: "Xoá" });
    await user.click(open);
    const dialog = await screen.findByRole("dialog", { name: "Xoá sản phẩm?" });
    expect(dialog.contains(document.activeElement)).toBe(true);
    await user.click(within(dialog).getByRole("button", { name: "Huỷ" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(document.activeElement).toBe(open);
    expect(sent("DELETE", "_records/products/1")).toHaveLength(0);

    await user.click(open);
    await user.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Xoá" }));
    await waitFor(() => expect(router.current()).toBe("/admin/products"));
    expect(sent("DELETE", "_records/products/1")).toHaveLength(1);
    expect(await screen.findByText("Đã xoá sản phẩm")).toBeTruthy();
  });
});
