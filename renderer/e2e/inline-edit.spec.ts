// Inline cell editing (`InlineEditPopover` — A4: MoneyColumn, NumberColumn, BadgeColumn) against the real Shop
// server (Rust, Go with E2E_SHOP=go, PHP with E2E_SHOP=php): clean static table cells at rest, controlled Popover
// without triggering row navigation, 422 inline validation error, 200 save + Toast + immediate cell refresh
// preserving many-to-many tags and Repeater items, per-row `disabled_when` / `can_update` gating on Orders, and
// axe WCAG 2.2 AA + zero horizontal scroll.
import { expect, test, type Page } from "@playwright/test";
import { expectNoSideScroll, expectNoViolations } from "./fixtures/axe";
import { ADMIN_STATE } from "./fixtures/login";

test.use({ storageState: ADMIN_STATE });

interface ProductRecordResponse {
  key: string;
  data: {
    price?: number;
    stock?: number;
    tag_ids?: unknown;
    option_groups?: unknown;
    options?: unknown;
    allergens?: unknown;
    channels?: unknown;
  };
}

function cellPatchResponse(page: Page, resource: string, key?: string) {
  return page.waitForResponse((res) => {
    if (res.request().method() !== "PATCH") return false;
    const pathname = new URL(res.url()).pathname;
    return key
      ? pathname === `/admin/_records/${resource}/${key}/_cell`
      : pathname.startsWith(`/admin/_records/${resource}/`) && pathname.endsWith("/_cell");
  });
}

test("inline edits product price and stock with 422 validation, preserves relations/repeaters, and passes axe", async ({
  page,
}) => {
  await page.goto("/admin/products?q=BK-0142");
  const table = page.getByRole("table", { name: "Danh sách sản phẩm" });
  await expect(table).toBeVisible();
  await expect(table).not.toHaveAttribute("aria-busy", "true");

  const row = table.locator("tbody tr", { hasText: "Bánh kem dâu 20 cm" });
  await expect(row).toBeVisible();

  // At rest, table rows never render raw text <input> or <select> controls (only clean text/badges + subtle buttons).
  await expect(table.locator("tbody input:not([type='checkbox']), tbody select")).toHaveCount(0);
  await expectNoViolations(page, "products table with inline-editable cells");
  await expectNoSideScroll(page, "products table with inline-editable cells");

  // Snapshot the full record before inline editing to verify pivot tags and repeater option_groups survive `/_cell`.
  const listRes = await page.request.get("/admin/_rows/products?q=BK-0142", {
    headers: { Accept: "application/json" },
  });
  expect(listRes.ok()).toBe(true);
  const key = String(((await listRes.json()) as { data: { _key: string | number }[] }).data[0]?._key ?? "");
  expect(key).not.toBe("");

  const beforeRes = await page.request.get(`/admin/_records/products/${key}`, {
    headers: { Accept: "application/json" },
  });
  expect(beforeRes.ok()).toBe(true);
  const before = (await beforeRes.json()) as ProductRecordResponse;
  expect(Array.isArray(before.data.tag_ids) && before.data.tag_ids.length).toBeGreaterThan(0);
  expect(Array.isArray(before.data.option_groups) && before.data.option_groups.length).toBeGreaterThan(0);

  // Clicking the price cell opens the controlled Popover and must NOT trigger row navigation to the view/edit page.
  const priceTrigger = row.getByRole("button", { name: /^Sửa Giá bán:/ });
  await expect(priceTrigger).toContainText("390.000");
  await priceTrigger.click();
  await expect(page).toHaveURL(/\/admin\/products\?q=BK-0142$/);

  const popover = page.getByRole("dialog", { name: /^Sửa Giá bán:/ });
  await expect(popover).toBeVisible();
  await expectNoViolations(page, "inline-edit popover open");
  await expectNoSideScroll(page, "inline-edit popover open");

  const priceInput = popover.getByRole("textbox", { name: /Giá bán/ });
  await expect(priceInput).toHaveValue("390.000");

  // Negative price hits server validation (422) and displays the error inline without closing the Popover.
  await priceInput.fill("-5000");
  const refused = cellPatchResponse(page, "products", key);
  await popover.getByRole("button", { name: "Lưu" }).click();
  const res422 = await refused;
  expect(res422.status()).toBe(422);
  const body422 = (await res422.json()) as { errors?: { price?: string[] } };
  const errMsg = body422.errors?.price?.[0] ?? "";
  expect(errMsg).toContain("0");
  await expect(popover).toBeVisible();
  await expect(priceInput).toHaveAttribute("aria-invalid", "true");
  await expect(popover.getByRole("alert")).toHaveText(errMsg);
  await expectNoViolations(page, "inline-edit popover 422 error");

  // Escape cancels and keeps the original cell value.
  await page.keyboard.press("Escape");
  await expect(popover).toBeHidden();
  await expect(row.getByRole("button", { name: /^Sửa Giá bán:/ })).toContainText("390.000");

  // Re-open, submit a valid price via Enter, verify Toast + immediate cell update.
  await row.getByRole("button", { name: /^Sửa Giá bán:/ }).click();
  const reopened = page.getByRole("dialog", { name: /^Sửa Giá bán:/ });
  const reopenedInput = reopened.getByRole("textbox", { name: /Giá bán/ });
  await reopenedInput.fill("415000");
  const savedPrice = cellPatchResponse(page, "products", key);
  await reopenedInput.press("Enter");
  expect((await savedPrice).status()).toBe(200);
  await expect(page.getByText("Đã cập nhật Giá bán")).toBeVisible();
  await expect(reopened).toBeHidden();
  await expect(row.getByRole("button", { name: /^Sửa Giá bán:/ })).toContainText("415.000");

  // Edit NumberColumn `stock` as well.
  await row.getByRole("button", { name: /^Sửa Tồn kho:/ }).click();
  const stockPopover = page.getByRole("dialog", { name: /^Sửa Tồn kho:/ });
  const stockInput = stockPopover.getByRole("textbox", { name: "Tồn kho" });
  await stockInput.fill("40");
  const savedStock = cellPatchResponse(page, "products", key);
  await stockPopover.getByRole("button", { name: "Lưu" }).click();
  expect((await savedStock).status()).toBe(200);
  await expect(page.getByText("Đã cập nhật Tồn kho")).toBeVisible();
  await expect(row.getByRole("button", { name: /^Sửa Tồn kho:/ })).toContainText("40");

  // Confirm full record integrity (many-to-many tag_ids, repeater option_groups, JSON array fields untouched).
  const afterRes = await page.request.get(`/admin/_records/products/${key}`, {
    headers: { Accept: "application/json" },
  });
  expect(afterRes.ok()).toBe(true);
  const after = (await afterRes.json()) as ProductRecordResponse;
  expect(after.data.price).toBe(415_000);
  expect(after.data.stock).toBe(40);
  expect(after.data.tag_ids).toEqual(before.data.tag_ids);
  expect(after.data.option_groups).toEqual(before.data.option_groups);
  expect(after.data.options).toEqual(before.data.options);
  expect(after.data.allergens).toEqual(before.data.allergens);
  expect(after.data.channels).toEqual(before.data.channels);

  // Restore original price and stock so subsequent tests see the seeded figures.
  await row.getByRole("button", { name: /^Sửa Giá bán:/ }).click();
  const restorePriceDialog = page.getByRole("dialog", { name: /^Sửa Giá bán:/ });
  await restorePriceDialog.getByRole("textbox", { name: /Giá bán/ }).fill("390000");
  const restoredPrice = cellPatchResponse(page, "products", key);
  await restorePriceDialog.getByRole("button", { name: "Lưu" }).click();
  expect((await restoredPrice).status()).toBe(200);

  await row.getByRole("button", { name: /^Sửa Tồn kho:/ }).click();
  const restoreStockDialog = page.getByRole("dialog", { name: /^Sửa Tồn kho:/ });
  await restoreStockDialog.getByRole("textbox", { name: "Tồn kho" }).fill("32");
  const restoredStock = cellPatchResponse(page, "products", key);
  await restoreStockDialog.getByRole("button", { name: "Lưu" }).click();
  expect((await restoredStock).status()).toBe(200);
});

test("orders badge inline edit respects per-row disabled_when on total and can_update lock on cancelled orders", async ({
  page,
}) => {
  // 1. Waiting orders (`new`): both `Tổng` and `Trạng thái` are inline-editable.
  await page.goto("/admin/orders?filter[status]=new");
  const waitingRows = page.getByRole("main").locator("table tbody tr");
  const firstWaiting = waitingRows.first();
  await expect(firstWaiting).toContainText("Chờ xử lý");
  await expect(firstWaiting.getByRole("button", { name: /^Sửa Tổng:/ })).toBeVisible();
  const statusBtn = firstWaiting.getByRole("button", { name: /^Sửa Trạng thái: Chờ xử lý/ });
  await expect(statusBtn).toBeVisible();

  await statusBtn.click();
  const statusPopover = page.getByRole("dialog", { name: /^Sửa Trạng thái:/ });
  await expect(statusPopover).toBeVisible();
  await expectNoViolations(page, "orders badge inline-edit popover open");
  await statusPopover.getByRole("combobox", { name: "Trạng thái" }).selectOption("ship");
  const updatedStatus = cellPatchResponse(page, "orders");
  await statusPopover.getByRole("button", { name: "Lưu" }).click();
  expect((await updatedStatus).status()).toBe(200);
  await expect(page.getByText("Đã cập nhật Trạng thái")).toBeVisible();
  await expect(statusPopover).toBeHidden();

  // 2. Refunded orders (`refund`): `Trạng thái` remains editable, while `Tổng` is locked by `disabled_when`.
  await page.goto("/admin/orders?filter[status]=refund");
  const refundRow = page.getByRole("main").locator("table tbody tr").first();
  await expect(refundRow).toContainText("Hoàn tiền");
  await expect(refundRow.getByRole("button", { name: /^Sửa Trạng thái: Hoàn tiền/ })).toBeVisible();
  await expect(refundRow.getByRole("button", { name: /^Sửa Tổng:/ })).toHaveCount(0);

  // 3. Cancelled orders (`cancel`): `can_update` is false, so neither `Trạng thái` nor `Tổng` is inline-editable.
  await page.goto("/admin/orders?filter[status]=cancel");
  const cancelledRow = page.getByRole("main").locator("table tbody tr").first();
  await expect(cancelledRow).toContainText("Đã huỷ");
  await expect(cancelledRow.getByRole("button", { name: /^Sửa / })).toHaveCount(0);
});
