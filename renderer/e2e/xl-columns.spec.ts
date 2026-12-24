// Columns with `hide_below: "xl"` (schema/v1 1.25) on the real orders list of Shop, which has none, so the answer of `_schema`
// is changed on its way:
// - left out at 1200 px and back at 1440 px, with 1279 and 1280 px as the border; on the cards of a phone they stay;
// - still in the column menu, where turning one on shows it at 1200 px, and in the CSV file;
// - a table that is too wide even so scrolls inside its card, and the page does not.
import { readFile } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";
import { expectNoSideScroll, expectNoViolations } from "./fixtures/axe";
import { ADMIN_STATE } from "./fixtures/login";

test.use({ storageState: ADMIN_STATE });

interface SchemaColumn {
  name: string;
  hide_below?: string;
  min_width?: number;
}

async function openOrders(page: Page, width: number, change: (column: SchemaColumn) => void = () => undefined) {
  await page.setViewportSize({ width, height: 800 });
  await page.route(/\/admin\/_schema\?/, async (route) => {
    const response = await route.fetch();
    if (new URL(route.request().url()).searchParams.get("page") !== "orders") return route.fulfill({ response });
    const body = await response.json();
    for (const column of body.table.columns as SchemaColumn[]) {
      if (["customer.name", "customer_id", "placed_at"].includes(column.name)) column.hide_below = "xl";
      change(column);
    }
    await route.fulfill({ response, json: body });
  });
  await page.goto("/admin/orders");
  const table = page.getByRole("table", { name: "Danh sách đơn hàng" });
  await expect(table.locator("tbody tr").first()).toContainText(/\d{5}/);
  return table;
}

const ALL = ["Đơn", "Khách hàng", "Số món", "Tổng", "Trạng thái", "Lúc đặt"];
const NARROW = ["Đơn", "Số món", "Tổng", "Trạng thái"];

test("leaves the columns out at 1200 px, not at 1440 px, and keeps them on a phone", async ({ page }) => {
  const table = await openOrders(page, 1200);
  // The sorted column also says how it is sorted, so its text only starts with its label.
  const labels = async () => {
    const texts = await table.getByRole("columnheader").allTextContents();
    return texts.flatMap((text) => ALL.find((name) => text.startsWith(name)) ?? []);
  };
  const expectHeads = (names: string[]) => expect.poll(labels).toEqual(names);
  await expectHeads(NARROW);
  await expectNoSideScroll(page, "đơn hàng 1200px");
  await expectNoViolations(page, "cột ẩn dưới 1280 ở 1200px");
  for (const [width, names] of [[1440, ALL], [1279, NARROW], [1280, ALL]] as const) {
    await page.setViewportSize({ width, height: 800 });
    await expectHeads([...names]);
  }
  await page.setViewportSize({ width: 390, height: 844 });
  const card = table.locator("tbody tr").first();
  await expect(card.getByText("Khách hàng", { exact: true })).toBeVisible();
  await expect(card.getByText("Lúc đặt", { exact: true })).toBeVisible();
  await expectNoSideScroll(page, "đơn hàng 390px");
});

test("shows a column the user turns on, and exports all of them", async ({ page }) => {
  const table = await openOrders(page, 1200);
  const placed = table.getByRole("columnheader", { name: /Lúc đặt/ });
  await expect(placed).toHaveCount(0);
  await page.getByRole("button", { name: "Tùy chỉnh bảng" }).click();
  const menu = page.getByRole("dialog", { name: "Tùy chỉnh bảng" });
  const choice = menu.getByRole("switch", { name: "Hiển thị cột Lúc đặt" });
  await expect(choice).toHaveAttribute("aria-checked", "false");
  await choice.click();
  await expect(choice).toHaveAttribute("aria-checked", "true");
  await menu.getByRole("button", { name: "Đóng", exact: true }).last().click();
  await expect(placed).toBeVisible();
  await page.reload();
  await expect(placed).toBeVisible();
  await expect(table.getByRole("columnheader", { name: /Khách hàng/ })).toHaveCount(0);

  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Xuất CSV", exact: true }).click();
  const file = await readFile((await (await download).path())!, "utf8");
  expect(file.replace("\uFEFF", "").split("\r\n")[0]).toBe("Đơn,Khách hàng,Số món,Tổng,Trạng thái,Lúc đặt,Ghi chú");
});

test("still scrolls inside the card when the rest is too wide", async ({ page }) => {
  const table = await openOrders(page, 1200, (column) => {
    if (column.name === "code") column.min_width = 600;
    if (column.name === "note") column.min_width = 600;
  });
  await page.getByRole("button", { name: "Tùy chỉnh bảng" }).click();
  const menu = page.getByRole("dialog", { name: "Tùy chỉnh bảng" });
  const saved = page.waitForResponse((res) => res.request().method() === "PUT" && res.url().endsWith("/admin/_table-preferences/orders"));
  await menu.getByRole("switch", { name: "Hiển thị cột Ghi chú" }).click();
  expect((await saved).status()).toBe(200);
  await menu.getByRole("button", { name: "Đóng", exact: true }).last().click();
  await expect(table.getByRole("columnheader", { name: /Ghi chú/ })).toBeVisible();
  const box = table.locator("xpath=..");
  const scrolled = await box.evaluate((node) => ((node.scrollLeft = 200), [node.scrollWidth > node.clientWidth, node.scrollLeft]));
  expect(scrolled).toEqual([true, 200]);
  await expectNoSideScroll(page, "đơn hàng cuộn ngang trong thẻ 1200px");

  // Leave the account as it was for the specs after this one.
  await page.getByRole("button", { name: "Tùy chỉnh bảng" }).click();
  const reset = page.waitForResponse((res) => res.request().method() === "DELETE" && res.url().endsWith("/admin/_table-preferences/orders"));
  await menu.getByRole("button", { name: "Đặt lại mặc định" }).click();
  expect((await reset).status()).toBe(204);
});
