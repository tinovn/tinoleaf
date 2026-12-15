// Notification center against the real Shop server (Rust, or Go with E2E_SHOP=go): the topbar bell badge
// matches GET /admin/_notifications unread_count, opening the drawer and clicking the order notification
// navigates to that order's view page and reduces the unread count by 1. No hardcoded ids.
import { expect, test } from "@playwright/test";
import { ADMIN_STATE } from "./fixtures/login";

test.use({ storageState: ADMIN_STATE });

const JSON_ACCEPT = { Accept: "application/json" };

interface NotificationItem {
  id: string;
  status: string;
  title: string;
  body?: string;
  href?: string;
  read: boolean;
  created_at: string;
}

interface NotificationsPayload {
  unread_count: number;
  items: NotificationItem[];
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

test("bell matches API unread count and clicking an order notification opens the order view and decrements by 1", async ({
  page,
}) => {
  const beforeRes = await page.request.get("/admin/_notifications", { headers: JSON_ACCEPT });
  expect(beforeRes.status()).toBe(200);
  const before = (await beforeRes.json()) as NotificationsPayload;
  expect(before.unread_count, "seeded demo admin has unread notifications").toBeGreaterThanOrEqual(1);

  const orderNotification = before.items.find(
    (item) => !item.read && typeof item.href === "string" && /^\/admin\/orders\/[^/]+$/.test(item.href),
  );
  expect(orderNotification, "an unread notification linking to an order view page exists").toBeDefined();

  await page.goto("/admin");
  const bell = page.getByRole("button", { name: `Thông báo, ${before.unread_count} chưa đọc` });
  await expect(bell).toBeVisible();
  await expect(bell.locator("i")).toHaveText(String(before.unread_count));

  await bell.click();
  const drawer = page.getByRole("dialog", { name: "Thông báo" });
  await expect(drawer).toBeVisible();
  const itemButton = drawer.getByRole("button", { name: new RegExp(escapeRegex(orderNotification!.title)) });
  await expect(itemButton).toBeVisible();

  const readRes = page.waitForResponse(
    (res) =>
      res.request().method() === "POST" &&
      new URL(res.url()).pathname === `/admin/_notifications/${orderNotification!.id}/read`,
  );
  await itemButton.click();
  expect((await readRes).status()).toBe(200);

  await expect(drawer).toBeHidden();
  await expect(page).toHaveURL(new RegExp(`${escapeRegex(orderNotification!.href!)}$`));
  await expect(page.getByText("Thông tin đơn hàng")).toBeVisible();

  const expectedAfter = before.unread_count - 1;
  const afterRes = await page.request.get("/admin/_notifications", { headers: JSON_ACCEPT });
  expect(afterRes.status()).toBe(200);
  const after = (await afterRes.json()) as NotificationsPayload;
  expect(after.unread_count).toBe(expectedAfter);

  if (expectedAfter > 0) {
    const updatedBell = page.getByRole("button", { name: `Thông báo, ${expectedAfter} chưa đọc` });
    await expect(updatedBell).toBeVisible();
    await expect(updatedBell.locator("i")).toHaveText(String(expectedAfter));
  } else {
    const quietBell = page.getByRole("button", { name: "Thông báo", exact: true });
    await expect(quietBell).toBeVisible();
    await expect(quietBell.locator("i")).toHaveCount(0);
  }
});
