// Optimistic concurrency (schema 1.19) against the real Shop server (Rust, Go with E2E_SHOP=go, PHP with
// E2E_SHOP=php), where Product turns the check on: two sessions open the same product, the second one to save is
// shown a comparison instead of silently overwriting, "keep mine" sends only the fields it edited, "load latest"
// takes the server's values, and the inline cell editor warns with the new value. SHOTS_DIR (relative to
// renderer/) also saves the dialog at 1920, 1440 and 390 in both themes.
import { expect, test, type Browser, type Page } from "@playwright/test";
import { expectNoSideScroll, expectNoViolations } from "./fixtures/axe";
import { ADMIN_STATE } from "./fixtures/login";

test.describe.configure({ mode: "serial" });

const SKU = "E2E-CONFLICT-01";
const NAME = "Bánh thử sửa trùng";
const dir = process.env.SHOTS_DIR;

let key = "";

async function openPage(browser: Browser, options: { width?: number; height?: number; theme?: "light" | "dark" } = {}) {
  const context = await browser.newContext({
    storageState: ADMIN_STATE,
    locale: "vi-VN",
    timezoneId: "Asia/Ho_Chi_Minh",
    viewport: { width: options.width ?? 1440, height: options.height ?? 900 },
  });
  if (options.theme) {
    await context.addInitScript((theme) => window.localStorage.setItem("tinoleaf.theme", theme), options.theme);
  }
  return context.newPage();
}

async function openEdit(page: Page) {
  await page.goto(`/admin/products/${key}/edit`);
  await expect(page.getByRole("textbox", { name: "Tên" })).not.toHaveValue("");
}

/** Clicks Save and returns the status of the PATCH it sends. */
async function save(page: Page, button = "Lưu") {
  const answer = page.waitForResponse(
    (res) => res.request().method() === "PATCH" && new URL(res.url()).pathname === `/admin/_records/products/${key}`,
  );
  await page.getByRole("button", { name: button, exact: true }).click();
  return answer;
}

async function productData(page: Page) {
  const res = await page.request.get(`/admin/_records/products/${key}`, { headers: { Accept: "application/json" } });
  expect(res.ok()).toBe(true);
  return (await res.json()) as { version?: string; data: { name: string; price: number; stock: number } };
}

test.beforeAll(async ({ browser }) => {
  const page = await openPage(browser);
  await page.goto("/admin/products/create");
  await page.getByRole("textbox", { name: "Tên" }).fill(NAME);
  await page.getByRole("textbox", { name: "SKU" }).fill(SKU);
  await page.getByRole("combobox", { name: "Danh mục" }).fill("banh");
  await page.getByRole("option", { name: "Bánh kem" }).click();
  await page.getByRole("textbox", { name: "Giá bán" }).fill("100000");
  await page.getByRole("textbox", { name: "Tồn kho" }).fill("10");
  await page.getByRole("button", { name: "Tạo sản phẩm" }).click();
  await expect(page).toHaveURL(/\/admin\/products\/[^/]+\/edit$/);
  key = new URL(page.url()).pathname.split("/").at(-2) ?? "";
  expect(key).not.toBe("");
  expect((await productData(page)).version).toMatch(/^v1:[0-9a-f]{32}$/);
  await page.context().close();
});

test("the second session to save compares both sides, keeps its own edit and the other one's", async ({ browser }) => {
  const mine = await openPage(browser);
  const theirs = await openPage(browser);
  await openEdit(mine);
  await openEdit(theirs);

  await theirs.getByRole("textbox", { name: "Giá bán" }).fill("120000");
  expect((await save(theirs)).status()).toBe(200);

  await mine.getByRole("textbox", { name: "Tồn kho" }).fill("7");
  expect((await save(mine)).status()).toBe(409);

  const dialog = mine.getByRole("dialog", { name: "Phát hiện thay đổi mới trên máy chủ" });
  await expect(dialog).toBeVisible();
  const priceRow = dialog.getByRole("row", { name: /Giá bán/ });
  await expect(priceRow).toContainText("100.000");
  await expect(priceRow).toContainText("120.000");
  await expect(priceRow).toContainText("Đã đổi trên máy chủ");
  await expect(dialog.getByRole("row", { name: /Tồn kho/ })).toContainText("7");
  await expectNoViolations(mine, "hộp thoại đối chiếu sửa trùng");
  await expectNoSideScroll(mine, "hộp thoại đối chiếu sửa trùng");

  // Back to the form: nothing typed is lost and a banner leads back to the comparison.
  await dialog.getByRole("button", { name: "Quay lại biểu mẫu" }).click();
  await expect(dialog).toBeHidden();
  await expect(mine.getByRole("textbox", { name: "Tồn kho" })).toHaveValue("7");
  await mine.getByRole("button", { name: "Xem đối chiếu" }).click();
  await expect(dialog).toBeVisible();

  expect((await save(mine, "Ghi đè thay đổi của tôi")).status()).toBe(200);
  await expect(dialog).toBeHidden();
  await expect(mine.getByRole("textbox", { name: "Giá bán" })).toHaveValue("120.000");
  expect((await productData(mine)).data).toMatchObject({ price: 120000, stock: 7 });

  await mine.context().close();
  await theirs.context().close();
});

test("loading the latest version replaces the form and the next save goes through", async ({ browser }) => {
  const mine = await openPage(browser);
  const theirs = await openPage(browser);
  await openEdit(mine);
  await openEdit(theirs);

  await theirs.getByRole("textbox", { name: "Giá bán" }).fill("130000");
  expect((await save(theirs)).status()).toBe(200);
  await mine.getByRole("textbox", { name: "Giá bán" }).fill("99000");
  expect((await save(mine)).status()).toBe(409);

  const dialog = mine.getByRole("dialog", { name: "Phát hiện thay đổi mới trên máy chủ" });
  await expect(dialog.getByRole("row", { name: /Giá bán/ })).toContainText("Trùng trường đang sửa");
  await dialog.getByRole("button", { name: "Tải bản mới trên máy chủ" }).click();
  await expect(dialog).toBeHidden();
  await expect(mine.getByRole("textbox", { name: "Giá bán" })).toHaveValue("130.000");
  expect((await productData(mine)).data.price).toBe(130000);

  await mine.getByRole("textbox", { name: "Giá bán" }).fill("135000");
  expect((await save(mine)).status()).toBe(200);
  expect((await productData(mine)).data.price).toBe(135000);

  await mine.context().close();
  await theirs.context().close();
});

test("the inline cell editor warns with the new value and saves on the second press", async ({ browser }) => {
  const mine = await openPage(browser);
  const theirs = await openPage(browser);
  await mine.goto(`/admin/products?q=${SKU}`);
  await openEdit(theirs);
  await mine.getByRole("button", { name: /^Sửa Giá bán:/ }).click();
  const popover = mine.getByRole("dialog", { name: /^Sửa Giá bán:/ });
  await expect(popover).toBeVisible();

  await theirs.getByRole("textbox", { name: "Giá bán" }).fill("140000");
  expect((await save(theirs)).status()).toBe(200);

  const cellAnswer = () =>
    mine.waitForResponse(
      (res) => res.request().method() === "PATCH" && new URL(res.url()).pathname === `/admin/_records/products/${key}/_cell`,
    );
  await popover.getByRole("textbox", { name: /Giá bán/ }).fill("150000");
  let answer = cellAnswer();
  await popover.getByRole("button", { name: "Lưu" }).click();
  expect((await answer).status()).toBe(409);
  await expect(popover.getByRole("alert")).toContainText("140.000");
  await expectNoViolations(mine, "ô sửa nhanh bị sửa trùng");
  expect((await productData(mine)).data.price).toBe(140000);

  answer = cellAnswer();
  await popover.getByRole("button", { name: "Lưu" }).click();
  expect((await answer).status()).toBe(200);
  await expect(popover).toBeHidden();
  expect((await productData(mine)).data.price).toBe(150000);

  await mine.context().close();
  await theirs.context().close();
});

for (const width of [1920, 1440, 390]) {
  for (const theme of ["light", "dark"] as const) {
    test(`screenshot ${width} ${theme}`, async ({ browser }) => {
      test.skip(!dir, "only when SHOTS_DIR is set");
      const page = await openPage(browser, { width, height: width === 390 ? 844 : 1000, theme });
      const other = await openPage(browser);
      await openEdit(page);
      await openEdit(other);
      const before = (await productData(other)).data;
      await other.getByRole("textbox", { name: "Giá bán" }).fill(String(before.price + 5000));
      await other.getByRole("textbox", { name: "Tồn kho" }).fill(String(before.stock + 3));
      expect((await save(other)).status()).toBe(200);
      await page.getByRole("textbox", { name: "Tên" }).fill(`${NAME} (bản của tôi)`);
      await page.getByRole("textbox", { name: "Giá bán" }).fill("88000");
      expect((await save(page)).status()).toBe(409);
      await expect(page.getByRole("dialog", { name: "Phát hiện thay đổi mới trên máy chủ" })).toBeVisible();
      await expectNoSideScroll(page, `hộp thoại đối chiếu ${width}`);
      await page.screenshot({ path: `${dir}/doi-chieu-${width}-${theme}.png`, animations: "disabled" });
      await page.context().close();
      await other.context().close();
    });
  }
}
