// Layout rules checked on the real page: no empty column beside a lone overview widget at 1440, and no drop-down
// of the filter row cutting its text at 390.
import { expect, test, type Page } from "@playwright/test";
import { ADMIN_STATE } from "./fixtures/login";

test.use({ storageState: ADMIN_STATE });

test("at 1440 the latest-orders table, alone in its row, is as wide as the widget grid", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/admin");
  const latest = page.getByRole("region", { name: "Đơn mới nhất" });
  await expect(latest.getByRole("table")).toBeVisible();
  const grid = await latest.locator("..").boundingBox();
  const table = await latest.boundingBox();
  expect(table?.width).toBeCloseTo(grid?.width ?? 0, 0);
});

/** For each drop-down of the filter row: room for text inside it, and the width its chosen text needs. */
async function dropDownText(page: Page) {
  return page.getByRole("group", { name: /^Bộ lọc/ }).locator("select").evaluateAll((selects) =>
    (selects as HTMLSelectElement[]).map((select) => {
      const style = getComputedStyle(select);
      const probe = document.createElement("span");
      probe.style.cssText = "position:absolute;visibility:hidden;white-space:pre";
      probe.style.font = style.font;
      probe.style.letterSpacing = style.letterSpacing;
      probe.textContent = select.selectedOptions[0]?.textContent ?? "";
      document.body.append(probe);
      const need = probe.scrollWidth;
      probe.remove();
      const room = select.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
      return { label: select.getAttribute("aria-label"), text: probe.textContent, need, room, width: select.clientWidth };
    }),
  );
}

for (const theme of ["light", "dark"] as const) {
  test(`at 390 (${theme}) no drop-down of the product filters cuts its text, each at least 160 px`, async ({ page }) => {
    await page.addInitScript((value) => window.localStorage.setItem("tinoleaf.theme", value), theme);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/admin/products");
    await expect(page.getByRole("searchbox")).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    const boxes = await dropDownText(page);
    expect(boxes.length).toBeGreaterThanOrEqual(2);
    for (const box of boxes) {
      expect(box.need, `${box.label}: "${box.text}" fits`).toBeLessThanOrEqual(box.room);
      expect(box.width, `${box.label} is at least 160 px`).toBeGreaterThanOrEqual(160);
    }
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(0);
  });
}
