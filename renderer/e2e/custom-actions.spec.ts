// Custom actions against the real Shop server (Rust, or Go with E2E_SHOP=go): confirm a waiting order from its
// row menu, then cancel another from its view page, where a reason under 10 characters keeps the dialog open
// with the error under the field, and a full reason cancels the order with a toast.
import { expect, test, type Locator, type Page } from "@playwright/test";
import { ADMIN_STATE } from "./fixtures/login";

test.use({ storageState: ADMIN_STATE });

const MENU = /^Thao tác cho /;

async function codeOf(row: Locator): Promise<string> {
  const label = await row.getByRole("button", { name: MENU }).getAttribute("aria-label");
  return (label ?? "").replace(MENU, "");
}

function actionResponse(page: Page, action: string) {
  return page.waitForResponse(
    (res) => res.request().method() === "POST" && new URL(res.url()).pathname === `/admin/_action/orders/${action}`,
  );
}

test("confirm a waiting order from the row menu, then cancel one from its view page with a reason", async ({ page }) => {
  await page.goto("/admin/orders?filter[status]=new");
  const rows = page.getByRole("main").locator("table tbody tr");
  await expect(rows.nth(1)).toContainText("Chờ xử lý");
  const first = await codeOf(rows.nth(0));
  const second = await codeOf(rows.nth(1));
  expect(first).not.toBe("");
  expect(second).not.toBe(first);

  await rows.nth(0).getByRole("button", { name: MENU }).click();
  await page.getByRole("menuitem", { name: "Xác nhận & giao" }).click();
  const confirmDialog = page.getByRole("dialog");
  await expect(confirmDialog).toContainText("Xác nhận đơn hàng?");
  const confirmed = actionResponse(page, "confirm-order");
  await confirmDialog.getByRole("button", { name: "Xác nhận & giao" }).click();
  expect((await confirmed).status()).toBe(200);
  await expect(page.getByText(`Đã xác nhận đơn #${first}`)).toBeVisible();
  await expect(confirmDialog).toBeHidden();

  // The second order, from its view page.
  const secondRow = page.getByRole("main").locator("table tbody tr", { hasText: second });
  await secondRow.getByRole("button", { name: MENU }).click();
  await page.getByRole("menuitem", { name: "Xem", exact: true }).click();
  await expect(page).toHaveURL(/\/admin\/orders\/[^/]+$/);
  await page.getByRole("button", { name: "Huỷ đơn" }).click();
  const cancelDialog = page.getByRole("dialog");
  const reason = cancelDialog.getByRole("textbox", { name: "Lý do huỷ" });
  await reason.fill("ngắn");
  const refused = actionResponse(page, "cancel-order");
  await cancelDialog.getByRole("button", { name: "Huỷ đơn" }).click();
  expect((await refused).status()).toBe(422);
  await expect(cancelDialog).toBeVisible();
  await expect(reason).toHaveAttribute("aria-invalid", "true");
  await expect(cancelDialog).toContainText("Lý do huỷ cần ít nhất 10 ký tự.");
  await expect(reason).toHaveValue("ngắn");

  await reason.fill("Khách đổi ý, không nhận hàng nữa");
  const cancelled = actionResponse(page, "cancel-order");
  await cancelDialog.getByRole("button", { name: "Huỷ đơn" }).click();
  expect((await cancelled).status()).toBe(200);
  await expect(page.getByText(`Đã huỷ đơn #${second}`)).toBeVisible();
  await expect(cancelDialog).toBeHidden();
  // The record and its actions reload: the order now reads "Đã huỷ" and may not be cancelled again.
  await expect(page.getByRole("main").getByText("Đã huỷ", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Huỷ đơn" })).toHaveCount(0);
});
