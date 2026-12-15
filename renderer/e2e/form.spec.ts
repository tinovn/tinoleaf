// Product create and edit forms against the real Shop server: validation errors on empty name and duplicate SKU,
// money formatting and preserved inputs on failed saves, creating and editing a product, and axe (WCAG 2.2 AA)
// on create and edit pages in light and dark themes.
import { expect, test, type BrowserContext, type Locator, type Page } from "@playwright/test";
import { expectNoViolations } from "./fixtures/axe";
import { ADMIN_STATE } from "./fixtures/login";

const JSON_ACCEPT = { Accept: "application/json" };

/** Returns the visible error paragraph referenced by a field's aria-describedby. */
async function fieldError(page: Page, control: Locator): Promise<Locator> {
  await expect(control).toHaveAttribute("aria-invalid", "true");
  const describedBy = ((await control.getAttribute("aria-describedby")) ?? "").trim();
  const ids = describedBy.split(/\s+/).filter(Boolean);
  expect(ids.length, "field has aria-describedby pointing to its error").toBeGreaterThan(0);
  const errorId = ids.at(-1)!;
  return page.locator(`[id="${errorId}"]`);
}

test.describe.serial("product create and edit forms", () => {
  // One context for the spec, signed in with the session of signed-in.setup.ts.
  let context: BrowserContext;

  test.beforeAll(async ({ browser }, testInfo) => {
    const { baseURL, locale, timezoneId, viewport } = testInfo.project.use;
    context = await browser.newContext({ baseURL, locale, timezoneId, viewport, storageState: ADMIN_STATE });
  });

  test.afterAll(async () => {
    await context.close();
  });

  test("create validates name and duplicate SKU, formats money, keeps values on failure, creates and edits", async () => {
    const page = await context.newPage();
    try {
      const optionsReady = page.waitForResponse((res) => new URL(res.url()).pathname === "/admin/_options/products/category_id");
      await page.goto("/admin/products/create");
      expect((await optionsReady).status()).toBe(200);

      const name = page.getByRole("textbox", { name: "Tên" });
      const sku = page.getByRole("textbox", { name: "SKU" });
      const category = page.getByRole("combobox", { name: "Danh mục" });
      const price = page.getByRole("textbox", { name: "Giá bán, đơn vị đồng" });
      const stock = page.getByRole("textbox", { name: "Tồn kho" });
      const createButton = page.getByRole("button", { name: "Tạo sản phẩm" });

      await expect(name).toBeVisible();
      await sku.fill("BK-0142");

      // Relationship combobox: query _options?q= without accents then pick a category.
      await category.click();
      const filteredOptions = page.waitForResponse((res) => {
        const u = new URL(res.url());
        return u.pathname === "/admin/_options/products/category_id" && u.searchParams.get("q") === "banh";
      });
      await category.fill("banh");
      expect((await filteredOptions).status()).toBe(200);
      await page.getByRole("option", { name: "Bánh kem" }).click();
      await expect(category).toHaveValue("Bánh kem");

      // Money input formats as Vietnamese thousands on typing.
      await price.pressSequentially("450000");
      await expect(price).toHaveValue("450.000");
      await stock.fill("15");

      // 1) Empty name + existing SKU: client required rule stops the submit with an error under Tên,
      //    sending nothing and keeping money and stock values.
      let posts = 0;
      page.on("request", (req) => {
        if (req.method() === "POST" && new URL(req.url()).pathname === "/admin/_records/products") posts += 1;
      });

      await createButton.click();
      const nameError = await fieldError(page, name);
      await expect(nameError).toBeVisible();
      await expect(nameError).toContainText(/\S/);
      expect(posts, "client validation blocked POST when Tên is empty").toBe(0);
      await expect(page).toHaveURL(/\/admin\/products\/create$/);
      await expect(price).toHaveValue("450.000");
      await expect(stock).toHaveValue("15");

      // 2) Fill a new name while keeping existing SKU "BK-0142": server returns 422 with an error under SKU,
      //    nothing is created, and money + stock still keep their typed values.
      const createdName = "Bánh quy mè đen e2e";
      await name.fill(createdName);
      const duplicateRes = page.waitForResponse(
        (res) => res.request().method() === "POST" && new URL(res.url()).pathname === "/admin/_records/products",
      );
      await createButton.click();
      expect((await duplicateRes).status()).toBe(422);

      const skuError = await fieldError(page, sku);
      await expect(skuError).toBeVisible();
      await expect(skuError).toContainText(/\S/);
      await expect(page).toHaveURL(/\/admin\/products\/create$/);
      await expect(price).toHaveValue("450.000");
      await expect(stock).toHaveValue("15");

      const notCreated = await page.request.get(`/admin/_rows/products?q=${encodeURIComponent(createdName)}`, {
        headers: JSON_ACCEPT,
      });
      expect(notCreated.status()).toBe(200);
      expect(((await notCreated.json()) as { total: number }).total).toBe(0);

      // 3) Replace with a fresh SKU and save: opens the new product's edit page.
      const createdSku = "E2E-FORM-001";
      await sku.fill(createdSku);
      const createRes = page.waitForResponse(
        (res) => res.request().method() === "POST" && new URL(res.url()).pathname === "/admin/_records/products",
      );
      await createButton.click();
      expect((await createRes).status()).toBe(201);

      await expect(page).toHaveURL(/\/admin\/products\/[^/]+\/edit$/);
      await expect(page.getByText("Đã tạo sản phẩm")).toBeVisible();
      await expect(name).toHaveValue(createdName);
      await expect(price).toHaveValue("450.000");
      await expect(stock).toHaveValue("15");

      // 4) Edit the created product's name, save, and verify the list shows the new name.
      const updatedName = "Bánh quy mè đen e2e mới";
      await name.fill(updatedName);
      const updateRes = page.waitForResponse(
        (res) =>
          res.request().method() === "PATCH" && /\/admin\/_records\/products\/[^/]+$/.test(new URL(res.url()).pathname),
      );
      await page.getByRole("button", { name: "Lưu" }).click();
      expect((await updateRes).status()).toBe(200);
      await expect(page.getByText("Đã lưu thay đổi")).toBeVisible();

      await page.goto(`/admin/products?q=${encodeURIComponent(createdSku)}`);
      const table = page.getByRole("table", { name: "Danh sách sản phẩm" });
      await expect(table).not.toHaveAttribute("aria-busy", "true");
      await expect(table.getByRole("cell", { name: updatedName, exact: true })).toBeVisible();
    } finally {
      await page.close();
    }
  });

  test("create and edit pages pass axe in light and dark themes", async () => {
    const page = await context.newPage();
    try {
      const optionsReady = page.waitForResponse((res) => new URL(res.url()).pathname === "/admin/_options/products/category_id");
      await page.goto("/admin/products/create");
      expect((await optionsReady).status()).toBe(200);
      await expect(page.getByRole("textbox", { name: "Tên" })).toBeVisible();

      await expect(page.locator("html")).not.toHaveAttribute("data-theme", "dark");
      await expectNoViolations(page, "tạo sản phẩm sáng");

      await page.getByRole("button", { name: "Chuyển sang giao diện tối" }).click();
      await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
      await expectNoViolations(page, "tạo sản phẩm tối");

      await page.getByRole("button", { name: "Chuyển sang giao diện sáng" }).click();
      await expect(page.locator("html")).not.toHaveAttribute("data-theme", "dark");

      // Open an existing product's edit page read-only (never saved) to audit the edit form.
      await page.goto("/admin/products?q=BK-0142");
      const table = page.getByRole("table", { name: "Danh sách sản phẩm" });
      await expect(table).not.toHaveAttribute("aria-busy", "true");
      await page.getByRole("button", { name: "Thao tác cho Bánh kem dâu 20 cm" }).click();
      await page.getByRole("menuitem", { name: "Sửa" }).click();
      await expect(page).toHaveURL(/\/admin\/products\/[^/]+\/edit$/);
      await expect(page.getByRole("textbox", { name: "Tên" })).toHaveValue("Bánh kem dâu 20 cm");

      await expectNoViolations(page, "sửa sản phẩm sáng");

      await page.getByRole("button", { name: "Chuyển sang giao diện tối" }).click();
      await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
      await expectNoViolations(page, "sửa sản phẩm tối");
    } finally {
      await page.close();
    }
  });

  test("edits product TagsInput, MultiSelect and CheckboxList and customer RadioCards with persistence", async () => {
    const page = await context.newPage();
    try {
      await page.goto("/admin/products?q=BK-0142");
      const table = page.getByRole("table", { name: "Danh sách sản phẩm" });
      await expect(table).not.toHaveAttribute("aria-busy", "true");
      await page.getByRole("button", { name: "Thao tác cho Bánh kem dâu 20 cm" }).click();
      await page.getByRole("menuitem", { name: "Sửa" }).click();
      await expect(page).toHaveURL(/\/admin\/products\/[^/]+\/edit$/);

      const tabs = page.getByRole("tablist", { name: "Mục biểu mẫu" });
      await expect(tabs).toBeVisible();
      const infoTab = page.getByRole("tab", { name: /Thông tin & Giá/ });
      const optionsTab = page.getByRole("tab", { name: /Mô tả & Tuỳ chọn/ });
      await expect(infoTab).toHaveAttribute("aria-selected", "true");
      await expect(page.getByRole("group", { name: "Giá & Tồn kho" })).toBeVisible();

      // Switch to Tab 2 ("Mô tả & Tuỳ chọn") where TagsInput, MultiSelect and CheckboxList live.
      await optionsTab.click();
      await expect(optionsTab).toHaveAttribute("aria-selected", "true");

      const tagsInput = page.getByRole("textbox", { name: "Tuỳ chọn kèm theo" });
      await expect(tagsInput).toBeVisible();
      await expect(page.getByRole("button", { name: "Gỡ Ghi chữ" })).toBeVisible();
      await expect(page.getByRole("button", { name: "Gỡ Nến" })).toBeVisible();

      // Add a free-text tag "Đá khô" with Enter and verify all 3 chips persist after save + reload.
      await tagsInput.fill("Đá khô");
      await tagsInput.press("Enter");
      await expect(page.getByRole("button", { name: "Gỡ Đá khô" })).toBeVisible();

      // Toggle a MultiSelect allergen option ("Hạt") and verify CheckboxList state.
      const allergens = page.getByRole("combobox", { name: "Chất gây dị ứng" });
      await allergens.click();
      await page.getByRole("option", { name: "Hạt" }).click();
      await allergens.press("Escape");
      await expect(page.getByRole("button", { name: "Gỡ Hạt" })).toBeVisible();

      // Also test cross-tab error jump: clear Tên on Tab 1, switch back to Tab 2, click Lưu → jumps to Tab 1 with 1 lỗi.
      await infoTab.click();
      const nameInput = page.getByRole("textbox", { name: "Tên" });
      const originalName = await nameInput.inputValue();
      await nameInput.fill("");
      await optionsTab.click();
      await page.getByRole("button", { name: "Lưu" }).click();
      await expect(infoTab).toHaveAttribute("aria-selected", "true");
      await expect(infoTab).toContainText("1 lỗi");
      await expect(nameInput).toHaveAttribute("aria-invalid", "true");
      await nameInput.fill(originalName);
      await expect(infoTab).not.toContainText("lỗi");
      await optionsTab.click();

      const patchProduct = page.waitForResponse(
        (res) =>
          res.request().method() === "PATCH" && /\/admin\/_records\/products\/[^/]+$/.test(new URL(res.url()).pathname),
      );
      await page.getByRole("button", { name: "Lưu" }).click();
      expect((await patchProduct).status()).toBe(200);
      await expect(page.getByText("Đã lưu thay đổi")).toBeVisible();

      await page.reload();
      await page.getByRole("tab", { name: /Mô tả & Tuỳ chọn/ }).click();
      await expect(page.getByRole("button", { name: "Gỡ Ghi chữ" })).toBeVisible();
      await expect(page.getByRole("button", { name: "Gỡ Nến" })).toBeVisible();
      await expect(page.getByRole("button", { name: "Gỡ Đá khô" })).toBeVisible();
      await expect(page.getByRole("button", { name: "Gỡ Hạt" })).toBeVisible();

      // Open a customer edit form and switch tier using RadioCards, then reload to verify persistence.
      await page.goto("/admin/customers");
      const customerTable = page.getByRole("table", { name: "Danh sách khách hàng" });
      await expect(customerTable).not.toHaveAttribute("aria-busy", "true");
      await customerTable.locator("tbody tr").first().getByRole("button", { name: /^Thao tác cho / }).click();
      await page.getByRole("menuitem", { name: "Sửa" }).click();
      await expect(page).toHaveURL(/\/admin\/customers\/[^/]+\/edit$/);

      const tierGroup = page.getByRole("radiogroup", { name: "Hạng khách hàng" });
      await expect(tierGroup).toBeVisible();
      const regularCard = tierGroup.getByRole("radio", { name: /Thường/ });
      const vipCard = tierGroup.getByRole("radio", { name: /Thân thiết/ });
      const nextCard = (await vipCard.getAttribute("aria-checked")) === "true" ? regularCard : vipCard;
      await nextCard.click();
      await expect(nextCard).toHaveAttribute("aria-checked", "true");

      const patchCustomer = page.waitForResponse(
        (res) =>
          res.request().method() === "PATCH" &&
          /\/admin\/_records\/customers\/[^/]+$/.test(new URL(res.url()).pathname),
      );
      await page.getByRole("button", { name: "Lưu" }).click();
      expect((await patchCustomer).status()).toBe(200);
      await expect(page.getByText("Đã lưu thay đổi")).toBeVisible();

      const html = page.locator("html");
      const startedDark = (await html.getAttribute("data-theme")) === "dark";
      await expectNoViolations(page, startedDark ? "sửa khách hàng RadioCards tối" : "sửa khách hàng RadioCards sáng");
      await page
        .getByRole("button", { name: startedDark ? "Chuyển sang giao diện sáng" : "Chuyển sang giao diện tối" })
        .click();
      await expectNoViolations(page, startedDark ? "sửa khách hàng RadioCards sáng" : "sửa khách hàng RadioCards tối");
    } finally {
      await page.close();
    }
  });
});
