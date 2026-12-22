// Create and edit pages through the whole app: browser rules, payload, 422 on the right fields, refreshed session,
// ended session, 403, a fresh record on every visit, and delete with confirmation.
import { act, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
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
    // The empty SKU is left out: the app applies its own default.
    expect(sent("POST", "_records/products")[0]?.body).toEqual({ name: "Bánh mì", price: 25000, visible: true });
    expect(await screen.findByText("Đã tạo sản phẩm")).toBeTruthy();
  });
});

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
    // Only what changed: a field someone else changed meanwhile is not written back with the old value.
    expect(sent("PATCH", "_records/products/1")[0]?.body).toEqual({ name: "Bánh kem dâu 22 cm" });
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

  it("an ended session keeps what was typed, stays and offers the sign-in page in a new tab; Save works after", async () => {
    const user = userEvent.setup();
    let ended = false;
    const session: Route = (req) =>
      ended && (req.url.pathname === "/admin/_me" || req.method === "PATCH")
        ? json({ message: "Unauthenticated." }, 401)
        : undefined;
    const saved = answer("PATCH", "_records/products/1", () => json({ key: "1" }));
    const { sent, router } = renderPanel("/admin/products/1/edit", [session, saved]);
    const name = await screen.findByDisplayValue("Bánh kem dâu 20 cm");
    await user.type(name, " mới");
    ended = true;
    await user.click(screen.getByRole("button", { name: "Lưu" }));
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain("Phiên đăng nhập đã hết");
    const link = within(alert).getByRole("link", { name: "Mở trang đăng nhập ở tab mới" });
    expect(link.getAttribute("href")).toBe("/admin/login");
    expect(link.getAttribute("target")).toBe("_blank");
    expect(link.getAttribute("rel")).toContain("noopener");
    expect(router.current()).toBe("/admin/products/1/edit");
    expect(name).toHaveProperty("value", "Bánh kem dâu 20 cm mới");
    expect(sent("PATCH", "_records/products/1")).toHaveLength(0);

    ended = false; // signed in again in the other tab, as the same user
    await user.click(screen.getByRole("button", { name: "Lưu" }));
    expect(await screen.findByText("Đã lưu thay đổi")).toBeTruthy();
    expect(sent("PATCH", "_records/products/1")[0]?.body).toEqual({ name: "Bánh kem dâu 20 cm mới" });
  });

  it("an ended session with nothing typed goes to the login page", async () => {
    const user = userEvent.setup();
    let ended = false;
    const session: Route = (req) =>
      ended && req.url.pathname === "/admin/_me" ? json({ message: "Unauthenticated." }, 401) : undefined;
    const { router, sent } = renderPanel("/admin/products/1/edit", [session]);
    await screen.findByDisplayValue("Bánh kem dâu 20 cm");
    ended = true;
    await user.click(screen.getByRole("button", { name: "Lưu" }));
    await waitFor(() => expect(router.current()).toBe("/admin/login?next=%2Fadmin%2Fproducts%2F1%2Fedit"));
    expect(sent("PATCH", "_records/products/1")).toHaveLength(0);
  });

  it("coming back to an edit page starts from the record as it is now, not the cached copy", async () => {
    let name = "Bánh kem dâu 20 cm";
    const record: Route = (req) => {
      if (req.method !== "GET" || req.url.pathname !== "/admin/_records/products/1") return undefined;
      const body = fixture("record.shop-product") as { data: Record<string, unknown> };
      return json({ ...body, data: { ...body.data, name } });
    };
    const { router } = renderPanel("/admin/products/1/edit", [record]);
    await screen.findByDisplayValue("Bánh kem dâu 20 cm");
    act(() => router.navigate("/admin/products"));
    await screen.findByRole("searchbox");
    name = "Bánh kem dâu 24 cm";
    act(() => router.navigate("/admin/products/1/edit"));
    expect(await screen.findByDisplayValue("Bánh kem dâu 24 cm")).toBeTruthy();
    expect(screen.queryByDisplayValue("Bánh kem dâu 20 cm")).toBeNull();
  });

  it("a failed background refetch (network back) leaves the open form and what was typed", async () => {
    const user = userEvent.setup();
    let broken = false;
    const down: Route = (req) =>
      broken && req.method === "GET" && /^\/admin\/_(schema|records)/.test(req.url.pathname)
        ? json({ message: "Server Error" }, 500)
        : undefined;
    const { requests } = renderPanel("/admin/products/1/edit", [down]);
    const name = await screen.findByDisplayValue("Bánh kem dâu 20 cm");
    await user.type(name, " mới");
    broken = true;
    const before = requests.length;
    act(() => {
      window.dispatchEvent(new Event("offline"));
      window.dispatchEvent(new Event("online"));
    });
    await waitFor(() => expect(requests.length).toBeGreaterThan(before));
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(screen.getByRole("textbox", { name: "Tên sản phẩm" })).toHaveProperty("value", "Bánh kem dâu 20 cm mới");
    expect(screen.queryByText("Không tải được dữ liệu")).toBeNull();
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

describe("form layout", () => {
  it("renders a single-section form without max-w cap, in FormGrid with full-width rows for textarea, url, toggle and span=full", async () => {
    const singleSection: Route = (req) => {
      if (req.url.pathname !== "/admin/_schema" || req.url.searchParams.get("page") !== "products/create") return;
      const page = fixture("page.shop-products-create") as Record<string, unknown>;
      page.form = {
        sections: [
          {
            title: "Thông tin",
            fields: [
              { type: "text", name: "name", label: "Tên sản phẩm", span: "full" },
              { type: "text", name: "sku", label: "Mã sản phẩm" },
              { type: "text", name: "slug", label: "Đường dẫn" },
              { type: "text", name: "website", label: "Trang web", input: "url" },
              { type: "textarea", name: "description", label: "Mô tả" },
              { type: "toggle", name: "visible", label: "Hiện" },
            ],
          },
        ],
      };
      return json(page);
    };
    renderPanel("/admin/products/create", [singleSection]);
    const form = await screen.findByRole("form", { name: "Thêm sản phẩm" });
    expect(form.querySelector("[class*='max-w-[880px]']")).toBeNull();
    const grid = form.querySelector(".md\\:grid-cols-2");
    expect(grid).toBeTruthy();
    for (const label of ["Tên sản phẩm", "Trang web", "Mô tả"]) {
      expect(screen.getByLabelText(label).closest(".col-span-full")).toBeTruthy();
    }
    expect(screen.getByRole("switch", { name: "Hiện" }).closest(".col-span-full")).toBeTruthy();
    expect(screen.getByLabelText("Mã sản phẩm").closest(".col-span-full")).toBeNull();
    expect(screen.getByLabelText("Đường dẫn").closest(".col-span-full")).toBeNull();
  });

  it("places multiple main-only sections in PageGrid and spans an odd trailing section full width", async () => {
    const threeMain: Route = (req) => {
      if (req.url.pathname !== "/admin/_schema" || req.url.searchParams.get("page") !== "products/create") return;
      const page = fixture("page.shop-products-create") as Record<string, unknown>;
      page.form = {
        sections: [
          { title: "Khối 1", fields: [{ type: "text", name: "a", label: "Trường A" }] },
          { title: "Khối 2", fields: [{ type: "text", name: "b", label: "Trường B" }] },
          { title: "Khối 3", fields: [{ type: "text", name: "c", label: "Trường C" }] },
        ],
      };
      return json(page);
    };
    renderPanel("/admin/products/create", [threeMain]);
    const form = await screen.findByRole("form", { name: "Thêm sản phẩm" });
    const pageGrid = form.querySelector(".wide\\:grid-cols-2");
    expect(pageGrid).toBeTruthy();
    expect(screen.getByText("Khối 1").closest(".col-span-full")).toBeNull();
    expect(screen.getByText("Khối 2").closest(".col-span-full")).toBeNull();
    expect(screen.getByText("Khối 3").closest(".col-span-full")).toBeTruthy();
    // Single-field sections stay single-column so the lone field fills the card width.
    expect(form.querySelector(".md\\:grid-cols-2")).toBeNull();
  });

  it("spans checkbox_list, tags and radio cards full width while keeping radio list and multi_select in columns", async () => {
    const multiSection: Route = (req) => {
      if (req.url.pathname !== "/admin/_schema" || req.url.searchParams.get("page") !== "products/create") return;
      const page = fixture("page.shop-products-create") as Record<string, unknown>;
      page.form = {
        sections: [
          {
            title: "Phân loại",
            fields: [
              {
                type: "multi_select",
                name: "allergens",
                label: "Chất gây dị ứng",
                options: [{ value: "milk", label: "Sữa" }],
              },
              {
                type: "radio",
                name: "size",
                label: "Cỡ bánh",
                options: [{ value: "s", label: "Nhỏ" }],
              },
              {
                type: "checkbox_list",
                name: "channels",
                label: "Kênh mở bán",
                options: [{ value: "web", label: "Website" }],
              },
              {
                type: "radio",
                name: "tier",
                label: "Hạng khách hàng",
                cards: true,
                options: [{ value: "vip", label: "Thân thiết" }],
              },
              {
                type: "tags",
                name: "options",
                label: "Tuỳ chọn kèm theo",
                suggestions: ["Nến"],
              },
            ],
          },
        ],
      };
      return json(page);
    };
    renderPanel("/admin/products/create", [multiSection]);
    await screen.findByRole("form", { name: "Thêm sản phẩm" });
    expect(screen.getByRole("combobox", { name: "Chất gây dị ứng" }).closest(".col-span-full")).toBeNull();
    expect(screen.getByRole("radiogroup", { name: "Cỡ bánh" }).closest(".col-span-full")).toBeNull();
    expect(screen.getByRole("group", { name: "Kênh mở bán" }).closest(".col-span-full")).toBeTruthy();
    expect(screen.getByRole("radiogroup", { name: "Hạng khách hàng" }).closest(".col-span-full")).toBeTruthy();
    expect(screen.getByRole("textbox", { name: "Tuỳ chọn kèm theo" }).closest(".col-span-full")).toBeTruthy();
  });

  const tabbedCreatePage: Route = (req) => {
    if (req.url.pathname !== "/admin/_schema" || req.url.searchParams.get("page") !== "products/create") return;
    return json(fixture("page.shop-product-form-tabs"));
  };

  it("keeps typed values across tabs and submits fields from every tab and fieldset", async () => {
    const user = userEvent.setup();
    const created: Route = (req) =>
      req.method === "POST" && req.url.pathname === "/admin/_records/products" ? json({ key: "42" }, 201) : undefined;
    const { sent, router } = renderPanel("/admin/products/create", [tabbedCreatePage, created]);

    const tab1 = await screen.findByRole("tab", { name: "Thông tin & Giá" });
    const tab2 = screen.getByRole("tab", { name: "Hiển thị & Tuỳ chọn" });
    expect(tab1.getAttribute("aria-selected")).toBe("true");
    const panel = screen.getByRole("tabpanel");
    expect(panel.id).toBe(tab1.getAttribute("aria-controls"));
    expect(panel.getAttribute("aria-labelledby")).toBe(tab1.id);

    // Fill Tab 1 (including fields inside the Giá & Tồn kho fieldset).
    await user.type(field("Tên sản phẩm"), "Bánh mousse xoài");
    await user.type(field("Mã sản phẩm"), "BM-777");
    await user.type(field("Giá bán, đơn vị đồng"), "320000");

    // Switch to Tab 2, add a tag, then verify Tab 1 kept its values.
    await user.click(tab2);
    expect(tab2.getAttribute("aria-selected")).toBe("true");
    expect(screen.queryByRole("textbox", { name: "Tên sản phẩm" })).toBeNull();
    const tagsInput = field("Tuỳ chọn phục vụ");
    await user.type(tagsInput, "Ghi chữ{Enter}");
    expect(screen.getByRole("button", { name: "Gỡ Ghi chữ" })).toBeTruthy();

    // Switch back to Tab 1 and confirm values survived, then return to Tab 2 and save from Tab 2.
    await user.click(tab1);
    expect(field("Tên sản phẩm")).toHaveProperty("value", "Bánh mousse xoài");
    expect(field("Mã sản phẩm")).toHaveProperty("value", "BM-777");
    expect(field("Giá bán, đơn vị đồng")).toHaveProperty("value", "320.000");

    await user.click(tab2);
    await user.click(screen.getByRole("button", { name: "Tạo sản phẩm" }));
    await waitFor(() => expect(router.current()).toBe("/admin/products/42/edit"));
    expect(sent("POST", "_records/products")[0]?.body).toEqual({
      name: "Bánh mousse xoài",
      sku: "BM-777",
      price: 320000,
      stock: 0,
      serving_options: ["Ghi chữ"],
      visible: true,
    });
  });

  it("jumps back to the first tab with a 422 error, shows the red error pill, and focuses the field", async () => {
    const user = userEvent.setup();
    const invalid: Route = (req) =>
      req.method === "POST" && req.url.pathname === "/admin/_records/products"
        ? json({ message: "Validation failed.", errors: { sku: ["Mã sản phẩm đã có."] } }, 422)
        : undefined;
    renderPanel("/admin/products/create", [tabbedCreatePage, invalid]);

    await user.type(await screen.findByRole("textbox", { name: "Tên sản phẩm" }), "Bánh kem");
    await user.type(field("Mã sản phẩm"), "BK-0142");
    await user.type(field("Giá bán, đơn vị đồng"), "390000");

    // Move to Tab 2 and submit from there.
    const tab2 = screen.getByRole("tab", { name: "Hiển thị & Tuỳ chọn" });
    await user.click(tab2);
    expect(tab2.getAttribute("aria-selected")).toBe("true");
    await user.click(screen.getByRole("button", { name: "Tạo sản phẩm" }));

    // Automatically jumped back to Tab 1, showing the red error pill and focusing SKU.
    const skuError = await screen.findByText("Mã sản phẩm đã có.");
    const tab1 = screen.getByRole("tab", { name: /Thông tin & Giá/ });
    expect(tab1.getAttribute("aria-selected")).toBe("true");
    expect(tab1.textContent).toContain("1 lỗi");
    const pill = within(tab1).getByText("1 lỗi");
    expect(pill.className).toContain("bg-bad-bg");
    expect(pill.className).toContain("text-bad");
    const sku = field("Mã sản phẩm");
    expect(sku.getAttribute("aria-invalid")).toBe("true");
    expect(sku.getAttribute("aria-describedby")).toContain(skuError.id);
    expect(document.activeElement).toBe(sku);

    // Editing the invalid field clears the error and removes the red pill.
    await user.type(sku, "-NEW");
    expect(screen.queryByText("Mã sản phẩm đã có.")).toBeNull();
    expect(tab1.textContent).not.toContain("lỗi");
  });

  it("jumps back to Tab 1 on client validation failure while viewing Tab 2", async () => {
    const user = userEvent.setup();
    const { sent } = renderPanel("/admin/products/create", [tabbedCreatePage]);

    await screen.findByRole("tab", { name: "Thông tin & Giá" });
    await user.click(screen.getByRole("tab", { name: "Hiển thị & Tuỳ chọn" }));
    await user.click(screen.getByRole("button", { name: "Tạo sản phẩm" }));

    const tab1 = await screen.findByRole("tab", { name: /Thông tin & Giá/ });
    expect(tab1.getAttribute("aria-selected")).toBe("true");
    // name, sku and price are required on Tab 1.
    expect(tab1.textContent).toContain("3 lỗi");
    expect(document.activeElement).toBe(field("Tên sản phẩm"));
    expect(sent("POST", "_records/products")).toHaveLength(0);
  });

  it("draws 3- and 4-column static grids, responsive spans, and flat semantic fieldsets without shadow-card", async () => {
    const multiGridPage: Route = (req) => {
      if (req.url.pathname !== "/admin/_schema" || req.url.searchParams.get("page") !== "products/create") return;
      const page = fixture("page.shop-products-create") as Record<string, unknown>;
      page.form = {
        columns: 4,
        sections: [
          {
            title: "Thông số kỹ thuật",
            columns: 4,
            fields: [],
            items: [
              { type: "text", name: "title", label: "Tiêu đề", span: 3 },
              { type: "text", name: "code", label: "Mã", span: 1 },
              {
                type: "fieldset",
                title: "Giá & Tồn kho",
                columns: 3,
                fields: [
                  { type: "money", name: "price", label: "Giá bán", currency: "VND", span: 2 },
                  { type: "number", name: "stock", label: "Tồn kho", span: 1 },
                ],
              },
            ],
          },
        ],
      };
      return json(page);
    };
    renderPanel("/admin/products/create", [multiGridPage]);
    const form = await screen.findByRole("form", { name: "Thêm sản phẩm" });

    // Section uses static 4-column responsive classes (collapses to grid-cols-1 at 390 px).
    const sectionGrid = form.querySelector(".lg\\:grid-cols-4");
    expect(sectionGrid).toBeTruthy();
    expect(sectionGrid?.className).toContain("grid-cols-1");

    // Span 3 uses responsive breakpoints (no bare col-span-3 that would break 390 px).
    const titleWrap = screen.getByLabelText("Tiêu đề").closest(".lg\\:col-span-3");
    expect(titleWrap).toBeTruthy();
    expect(titleWrap?.className.split(/\s+/)).not.toContain("col-span-3");

    // Fieldset is a semantic <fieldset> + <legend>, flat without shadow-card, with 3-col inner grid.
    const group = screen.getByRole("group", { name: "Giá & Tồn kho" });
    expect(group.tagName).toBe("FIELDSET");
    expect(group.className).toContain("rounded-tile");
    expect(group.className).toContain("border-line");
    expect(group.className).not.toContain("shadow-card");
    const fsGrid = group.querySelector(".lg\\:grid-cols-3");
    expect(fsGrid).toBeTruthy();
    expect(fsGrid?.className).toContain("grid-cols-1");
    expect(screen.getByRole("textbox", { name: "Giá bán, đơn vị đồng" }).closest(".lg\\:col-span-2")).toBeTruthy();
  });
});

describe("create_another & floating SaveBar (v1.20)", () => {
  const createAnotherSchema: Route = (req) => {
    if (req.url.pathname !== "/admin/_schema" || req.url.searchParams.get("page") !== "products/create") return;
    const page = fixture("page.shop-products-create") as Record<string, unknown>;
    page.form = {
      create_another: true,
      sections: [
        {
          title: "Thông tin",
          fields: [
            { type: "text", name: "name", label: "Tên sản phẩm", required: true, max_length: 120 },
            {
              type: "select",
              name: "category_id",
              label: "Danh mục",
              keep_on_create_another: true,
              options: [
                { value: "1", label: "Bánh kem" },
                { value: "2", label: "Bánh mì" },
              ],
            },
            { type: "text", name: "sku", label: "Mã sản phẩm", mono: true },
          ],
        },
      ],
    };
    return json(page);
  };

  it("prevents duplicate POST on rapid double-click of Save and create another, keeps marked fields, shows accessible link toast, focuses first input, and resets dirty=false", async () => {
    const user = userEvent.setup();
    let createCalls = 0;
    let resolvePost!: (res: Response) => void;
    const postRoute: Route = (req) => {
      if (req.method === "POST" && req.url.pathname === "/admin/_records/products") {
        createCalls += 1;
        return new Promise<Response>((r) => {
          resolvePost = r;
        }) as unknown as Response;
      }
      return undefined;
    };
    void postRoute;

    // Test rapid synchronous double-click + full create-another reset cycle:
    let nextId = 50;
    const syncPost: Route = (req) => {
      if (req.method === "POST" && req.url.pathname === "/admin/_records/products") {
        createCalls += 1;
        return json({ key: String(++nextId) }, 201);
      }
      return undefined;
    };

    const { router, sent } = renderPanel("/admin/products/create", [createAnotherSchema, syncPost]);
    const nameInput = await screen.findByRole("textbox", { name: "Tên sản phẩm" });
    const categorySelect = screen.getByLabelText("Danh mục") as HTMLSelectElement;
    const skuInput = screen.getByRole("textbox", { name: "Mã sản phẩm" });

    await user.type(nameInput, "Bánh su kem");
    await user.selectOptions(categorySelect, "2");
    await user.type(skuInput, "SK-01");

    const anotherBtn = screen.getByRole("button", { name: "Lưu và tạo tiếp" });
    // Two synchronous clicks in the same tick must only send 1 POST!
    act(() => {
      anotherBtn.click();
      anotherBtn.click();
    });

    await waitFor(() => expect(sent("POST", "_records/products")).toHaveLength(1));
    expect(createCalls).toBe(1);
    expect(router.current()).toBe("/admin/products/create");

    // `category_id` was retained, `name` and `sku` were cleared, focus returned to first field (`name`).
    await waitFor(() => expect(nameInput).toHaveProperty("value", ""));
    expect(skuInput).toHaveProperty("value", "");
    expect(categorySelect.value).toBe("2");
    expect(document.activeElement).toBe(nameInput);

    // Accessible status toast with link to open the newly created record (#51).
    const statusRegion = await screen.findByText(/Đã tạo sản phẩm\. Bạn có thể nhập tiếp bản ghi mới\./);
    expect(statusRegion.closest('[aria-live="polite"]')).toBeTruthy();
    const openLink = screen.getByRole("link", { name: "Mở bản ghi vừa tạo" });
    expect(openLink.getAttribute("href")).toBe("/admin/products/51/edit");

    // `dirty` is false immediately after Save and create another -> clicking Cancel leaves with NO warning dialog!
    await user.click(screen.getByRole("button", { name: "Huỷ" }));
    await waitFor(() => expect(router.current()).toBe("/admin/products"));
    expect(screen.queryByRole("dialog")).toBeNull();
    void resolvePost;
  });

  it("preserves all typed data when Save and create another receives 422", async () => {
    const user = userEvent.setup();
    const invalidPost: Route = (req) =>
      req.method === "POST" && req.url.pathname === "/admin/_records/products"
        ? json({ message: "Invalid", errors: { sku: ["Mã đã tồn tại."] } }, 422)
        : undefined;

    renderPanel("/admin/products/create", [createAnotherSchema, invalidPost]);
    const nameInput = await screen.findByRole("textbox", { name: "Tên sản phẩm" });
    const skuInput = screen.getByRole("textbox", { name: "Mã sản phẩm" });
    await user.type(nameInput, "Bánh kem socola");
    await user.type(skuInput, "DUP-01");

    await user.click(screen.getByRole("button", { name: "Lưu và tạo tiếp" }));
    expect(await screen.findByText("Mã đã tồn tại.")).toBeTruthy();
    expect(nameInput).toHaveProperty("value", "Bánh kem socola");
    expect(skuInput).toHaveProperty("value", "DUP-01");
  });

  it("shows floating SaveBar only when dirty and footer SaveBar is scrolled out of view, and never when no_floating_save_bar is true", async () => {
    const user = userEvent.setup();
    let observerCb: ((entries: Array<{ isIntersecting: boolean }>) => void) | null = null;
    const OriginalIO = globalThis.IntersectionObserver;
    class MockIO {
      constructor(cb: IntersectionObserverCallback) {
        observerCb = cb as unknown as (entries: Array<{ isIntersecting: boolean }>) => void;
      }
      observe() {}
      unobserve() {}
      disconnect() {}
      takeRecords() {
        return [];
      }
      root = null;
      rootMargin = "";
      thresholds = [0.1];
    }
    globalThis.IntersectionObserver = MockIO as unknown as typeof IntersectionObserver;

    try {
      const { container, unmount } = renderPanel("/admin/products/create", [createAnotherSchema]);
      const nameInput = await screen.findByRole("textbox", { name: "Tên sản phẩm" });

      // Clean + footer hidden (even when batched after an initial intersecting entry) -> no floating bar yet because clean.
      act(() => observerCb?.([{ isIntersecting: true }, { isIntersecting: false }]));
      expect(container.querySelector('[data-save-bar="floating"]')).toBeNull();

      // Dirty + footer hidden -> floating bar appears inside a display:contents wrapper directly under <form>!
      await user.type(nameInput, "Bánh tiramisu");
      const floatingEl = container.querySelector<HTMLElement>('[data-save-bar="floating"]');
      expect(floatingEl).toBeTruthy();
      const wrapperEl = floatingEl?.parentElement;
      expect(wrapperEl?.classList.contains("contents")).toBe(true);
      expect(wrapperEl?.parentElement?.tagName).toBe("FORM");

      // Focusing an input behind the floating bar measures [data-save-bar="floating"] (not the 0-box contents wrapper)
      // and scrolls the computed overflowY=auto scroll parent.
      const scrollHost = container.querySelector<HTMLElement>("#noi-dung")?.parentElement;
      expect(scrollHost).toBeTruthy();
      const scrollBySpy = vi.fn();
      if (scrollHost && wrapperEl && floatingEl) {
        scrollHost.className = "custom-scroll-host";
        scrollHost.style.overflowY = "auto";
        scrollHost.scrollBy = scrollBySpy;
        vi.spyOn(wrapperEl, "getBoundingClientRect").mockReturnValue(new DOMRect(0, 0, 0, 0));
        vi.spyOn(floatingEl, "getBoundingClientRect").mockReturnValue(new DOMRect(0, 560, 358, 64));
        vi.spyOn(nameInput, "getBoundingClientRect").mockReturnValue(new DOMRect(16, 540, 326, 42));
        nameInput.blur();
        nameInput.focus();
        expect(scrollBySpy).toHaveBeenCalledWith({ top: 46 });
      }

      // Dirty + footer enters view -> floating bar disappears (never both visible at once).
      act(() => observerCb?.([{ isIntersecting: true }]));
      expect(container.querySelector('[data-save-bar="floating"]')).toBeNull();
      unmount();

      // Opt-out `no_floating_save_bar: true` -> never renders floating bar.
      const noFloatSchema: Route = (req) => {
        if (req.url.pathname !== "/admin/_schema" || req.url.searchParams.get("page") !== "products/create") return;
        const page = fixture("page.shop-products-create") as Record<string, unknown>;
        page.form = {
          no_floating_save_bar: true,
          sections: [{ title: "Thông tin", fields: [{ type: "text", name: "name", label: "Tên sản phẩm" }] }],
        };
        return json(page);
      };
      const optOut = renderPanel("/admin/products/create", [noFloatSchema]);
      const nameOpt = await screen.findByRole("textbox", { name: "Tên sản phẩm" });
      act(() => observerCb?.([{ isIntersecting: false }]));
      await user.type(nameOpt, "Bánh flan");
      expect(optOut.container.querySelector('[data-save-bar="floating"]')).toBeNull();
    } finally {
      globalThis.IntersectionObserver = OriginalIO;
    }
  });
});
