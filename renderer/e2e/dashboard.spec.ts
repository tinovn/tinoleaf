// Dashboard against the real Shop server: the four KPI figures, the latest-orders table (5 rows),
// and axe (WCAG 2.2 AA) in light and dark themes.
import { expect, test } from "@playwright/test";
import { expectNoViolations } from "./fixtures/axe";
import { ADMIN_STATE } from "./fixtures/login";

test.use({ storageState: ADMIN_STATE });

const KPI_LABELS = ["Doanh thu tháng", "Đơn hàng", "Khách mới", "Sắp hết hàng"] as const;

test("dashboard shows the four figures, five latest orders, and passes axe in light and dark", async ({ page }) => {
  await page.goto("/admin");
  await expect(page).toHaveURL(/\/admin\/?$/);

  const main = page.getByRole("main");
  for (const label of KPI_LABELS) {
    const labelNode = main.getByText(label, { exact: true });
    await expect(labelNode).toBeVisible();
    const valueNode = labelNode.locator("xpath=following-sibling::p[1]");
    await expect(valueNode).toBeVisible();
    await expect(valueNode).toHaveText(/\d/);
  }

  const ordersTable = main.getByRole("table", { name: "Đơn mới nhất" });
  await expect(ordersTable).toBeVisible();
  await expect(ordersTable).not.toHaveAttribute("aria-busy", "true");
  const rows = ordersTable.locator("tbody tr");
  await expect(rows).toHaveCount(5);
  for (let i = 0; i < 5; i += 1) {
    await expect(rows.nth(i)).toContainText(/\S/);
  }

  await expect(page.locator("html")).not.toHaveAttribute("data-theme", "dark");
  await expectNoViolations(page, "tổng quan sáng");

  await page.getByRole("button", { name: "Chuyển sang giao diện tối" }).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await expectNoViolations(page, "tổng quan tối");
});

test("the revenue chart loads 14 days, switches to 7 days from the server, and stacks at 390", async ({ page }) => {
  const days = (url: string) =>
    page.waitForResponse((res) => res.url().endsWith(url) && res.ok()).then(async (res) => {
      const data = (await res.json()) as { labels: string[] };
      return data.labels.length;
    });
  const first = days("/_widgets/revenue-chart?range=14d");
  await page.goto("/admin");
  expect(await first).toBe(14);

  const chart = page.getByRole("region", { name: "Doanh thu theo ngày" });
  await expect(chart.getByRole("tab", { name: "14 ngày" })).toHaveAttribute("aria-selected", "true");
  const seven = days("/_widgets/revenue-chart?range=7d");
  await chart.getByRole("tab", { name: "7 ngày" }).click();
  expect(await seven).toBe(7);
  await expect(chart.getByRole("tab", { name: "7 ngày" })).toHaveAttribute("aria-selected", "true");

  await page.setViewportSize({ width: 390, height: 844 });
  const latest = page.getByRole("region", { name: "Đơn mới nhất" });
  const chartBox = await chart.boundingBox();
  const latestBox = await latest.boundingBox();
  expect(latestBox?.y ?? 0).toBeGreaterThan((chartBox?.y ?? 0) + (chartBox?.height ?? 0) - 1);
  expect(latestBox?.width).toBeCloseTo(chartBox?.width ?? 0, 0);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);
});
