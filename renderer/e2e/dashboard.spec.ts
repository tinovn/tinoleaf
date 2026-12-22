// Dashboard against the real Shop server: the four KPI figures, the latest-orders table (5 rows),
// and axe (WCAG 2.2 AA) in light and dark themes.
import { expect, test } from "@playwright/test";
import { expectNoViolations } from "./fixtures/axe";
import { ADMIN_STATE, clickAccountTheme } from "./fixtures/login";

test.use({ storageState: ADMIN_STATE });

const KPI_LABELS = ["Doanh thu", "Đơn hàng", "Giá trị đơn trung bình", "Sắp hết hàng"] as const;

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

  await clickAccountTheme(page, "Chuyển sang giao diện tối");
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await expectNoViolations(page, "tổng quan tối");
});

test("the revenue chart loads 30 days by default, follows the page period picker to 7 days, and stacks at 390", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const days = (match: (url: URL) => boolean) =>
    page
      .waitForResponse((res) => {
        if (!res.ok()) return false;
        const parsed = new URL(res.url());
        return parsed.pathname.endsWith("/_widgets/revenue-chart") && match(parsed);
      })
      .then(async (res) => {
        const data = (await res.json()) as { labels: string[] };
        return data.labels.length;
      });
  const first = days((u) => u.searchParams.get("period") === "30d" && !u.searchParams.get("range"));
  await page.goto("/admin");
  expect(await first).toBe(30);

  const chart = page.getByRole("region", { name: "Doanh thu theo ngày" });
  // Shop dashboard enables page-level dashboard_period, so the chart has no duplicate local range tabs.
  await expect(chart.getByRole("tablist", { name: "Khoảng thời gian" })).toHaveCount(0);

  const periodTabs = page.getByRole("main").getByRole("tablist", { name: "Kỳ thống kê" });
  await expect(periodTabs.getByRole("tab", { name: "30 ngày" })).toHaveAttribute("aria-selected", "true");
  const seven = days((u) => u.searchParams.get("period") === "7d" && !u.searchParams.get("range"));
  await periodTabs.getByRole("tab", { name: "7 ngày" }).click();
  expect(await seven).toBe(7);
  await expect(periodTabs.getByRole("tab", { name: "7 ngày" })).toHaveAttribute("aria-selected", "true");

  await page.setViewportSize({ width: 390, height: 844 });
  const latest = page.getByRole("region", { name: "Đơn mới nhất" });
  // The chart redraws for the new width: wait until the latest orders sit below it at the same width.
  await expect
    .poll(async () => {
      const chartBox = await chart.boundingBox();
      const latestBox = await latest.boundingBox();
      if (!chartBox || !latestBox) return "not laid out";
      const below = latestBox.y >= chartBox.y + chartBox.height - 1;
      const sameWidth = Math.abs(latestBox.width - chartBox.width) < 1;
      return below && sameWidth ? "stacked" : `chart ${JSON.stringify(chartBox)} latest ${JSON.stringify(latestBox)}`;
    })
    .toBe("stacked");
  const scrollWidth = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(scrollWidth).toBeLessThanOrEqual(390);
});

test("a main and a side widget sharing a row have equal height at 1440 and stack at 390", async ({ page }) => {
  // The Shop dashboard has only full rows: pair the revenue chart (main) with the latest orders (side) in the
  // schema the page receives, so the real layout is measured.
  await page.route(
    (url) => url.pathname.endsWith("/admin/_schema") && url.searchParams.get("page") === "",
    async (route) => {
      const response = await route.fetch();
      const body = (await response.json()) as { widgets?: { id: string; span?: string }[] };
      body.widgets = (body.widgets ?? []).filter((w) => w.id !== "orders-by-status");
      for (const widget of body.widgets) {
        if (widget.id === "revenue-chart") widget.span = "main";
        if (widget.id === "don-moi") widget.span = "side";
      }
      await route.fulfill({ response, json: body });
    },
  );
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/admin");

  const chart = page.getByRole("region", { name: "Doanh thu theo ngày" });
  const latest = page.getByRole("region", { name: "Đơn mới nhất" });
  await expect(chart.getByRole("group", { name: "Doanh thu theo ngày" })).toBeVisible();
  await expect(latest.getByRole("table", { name: "Đơn mới nhất" })).not.toHaveAttribute("aria-busy", "true");

  const boxes = async () => ({
    chart: await chart.boundingBox(),
    latest: await latest.boundingBox(),
    chartCard: await chart.locator("section").first().boundingBox(),
    latestCard: await latest.locator("section").first().boundingBox(),
  });
  await expect
    .poll(async () => {
      const b = await boxes();
      if (!b.chart || !b.latest || !b.chartCard || !b.latestCard) return "not laid out";
      const sameRow = Math.abs(b.chart.y - b.latest.y) <= 1;
      const sameHeight = Math.abs(b.chart.height - b.latest.height) <= 1;
      const cardsFill =
        Math.abs(b.chartCard.height - b.chart.height) <= 1 && Math.abs(b.latestCard.height - b.latest.height) <= 1;
      const sideBySide = b.latest.x > b.chart.x;
      return sameRow && sameHeight && cardsFill && sideBySide ? "paired" : JSON.stringify(b);
    })
    .toBe("paired");

  await page.setViewportSize({ width: 390, height: 844 });
  await expect
    .poll(async () => {
      const b = await boxes();
      if (!b.chart || !b.latest) return "not laid out";
      const stacked = b.latest.y >= b.chart.y + b.chart.height - 1;
      const sameWidth = Math.abs(b.chart.width - b.latest.width) <= 1;
      return stacked && sameWidth ? "stacked" : JSON.stringify(b);
    })
    .toBe("stacked");
});

test("an area_hero main widget fills stretched row height at 1440 and stacks at 390", async ({ page }) => {
  await page.route(
    (url) => url.pathname.endsWith("/admin/_schema") && url.searchParams.get("page") === "",
    async (route) => {
      const response = await route.fetch();
      const body = (await response.json()) as { widgets?: { id: string; span?: string; variant?: string }[] };
      body.widgets = (body.widgets ?? []).filter((w) => w.id !== "orders-by-status");
      for (const widget of body.widgets) {
        if (widget.id === "revenue-chart") {
          widget.variant = "area_hero";
          widget.span = "main";
        }
        if (widget.id === "don-moi") widget.span = "side";
      }
      await route.fulfill({ response, json: body });
    },
  );
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/admin");

  const hero = page.getByRole("main").locator("section.bg-hero");
  const latest = page.getByRole("region", { name: "Đơn mới nhất" });
  const plot = hero.getByRole("group", { name: "Doanh thu theo ngày" });
  const areaChart = plot.locator("..");

  await expect(hero).toBeVisible();
  await expect(plot).toBeVisible();
  await expect(plot.locator("svg path").first()).toBeVisible();
  await expect(plot.getByRole("status")).toContainText(/\d/);
  await expect(latest.getByRole("table", { name: "Đơn mới nhất" })).not.toHaveAttribute("aria-busy", "true");

  const boxes = async () => ({
    hero: await hero.boundingBox(),
    latest: await latest.boundingBox(),
    plot: await plot.boundingBox(),
    areaChart: await areaChart.boundingBox(),
  });

  await expect
    .poll(async () => {
      const b = await boxes();
      if (!b.hero || !b.latest || !b.plot || !b.areaChart) return "not laid out";
      const sameRow = Math.abs(b.hero.y - b.latest.y) <= 1;
      const sameHeight = Math.abs(b.hero.height - b.latest.height) <= 1;
      const sideBySide = b.latest.x > b.hero.x;
      const bottomGap = b.hero.y + b.hero.height - (b.areaChart.y + b.areaChart.height);
      const fillsHero = b.plot.height > 104 && bottomGap >= 0 && bottomGap <= 24;
      return sameRow && sameHeight && sideBySide && fillsHero
        ? "filled"
        : JSON.stringify({ ...b, bottomGap });
    })
    .toBe("filled");

  await page.setViewportSize({ width: 390, height: 844 });
  await expect
    .poll(async () => {
      const b = await boxes();
      if (!b.hero || !b.latest || !b.plot) return "not laid out";
      const stacked = b.latest.y >= b.hero.y + b.hero.height - 1;
      const sameWidth = Math.abs(b.hero.width - b.latest.width) <= 1;
      const shrunk = Math.abs(b.plot.height - 104) <= 1;
      return stacked && sameWidth && shrunk ? "stacked" : JSON.stringify(b);
    })
    .toBe("stacked");
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);
});

test("dashboard period picker switches 30d to 7d, toggles compare-to-previous, and stays free of overflow at 390", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/admin");

  const main = page.getByRole("main");
  const periodTabs = main.getByRole("tablist", { name: "Kỳ thống kê" });
  const periodSelect = main.getByRole("combobox", { name: "Kỳ thống kê" });
  await expect(periodTabs).toBeVisible();
  await expect(periodSelect).not.toBeVisible();
  await expect(periodTabs.getByRole("tab", { name: "30 ngày" })).toHaveAttribute("aria-selected", "true");

  const revLabel = main.getByText("Doanh thu", { exact: true });
  const revValue = revLabel.locator("xpath=following-sibling::p[1]");
  await expect(revValue).toHaveText(/\d/);
  const rev30d = await revValue.innerText();
  await expect(main.getByText(/^Kỳ trước:/).first()).toBeVisible();

  const stats7dResponse = page.waitForResponse(
    (res) =>
      res.ok() &&
      new URL(res.url()).pathname.endsWith("/_widgets/so-lieu") &&
      new URL(res.url()).searchParams.get("period") === "7d",
  );
  const chart7dResponse = page.waitForResponse(
    (res) =>
      res.ok() &&
      new URL(res.url()).pathname.endsWith("/_widgets/revenue-chart") &&
      new URL(res.url()).searchParams.get("period") === "7d",
  );
  await periodTabs.getByRole("tab", { name: "7 ngày" }).click();
  await expect(page).toHaveURL(/period=7d/);
  await stats7dResponse;
  const chart7dPayload = (await (await chart7dResponse).json()) as { labels: string[] };
  expect(chart7dPayload.labels).toHaveLength(7);
  await expect(revValue).not.toHaveText(rev30d);

  // Toggle "So với kỳ trước" OFF -> hides "Kỳ trước: ..." lines and sets compare=0 in URL.
  const compareSwitch = main.getByRole("switch", { name: "So với kỳ trước" });
  await expect(compareSwitch).toHaveAttribute("aria-checked", "true");
  await compareSwitch.click();
  await expect(page).toHaveURL(/compare=0/);
  await expect(main.getByText(/^Kỳ trước:/)).toHaveCount(0);

  // Toggle back ON -> restores "Kỳ trước: ..." and compare=1.
  await compareSwitch.click();
  await expect(page).toHaveURL(/compare=1/);
  await expect(main.getByText(/^Kỳ trước:/).first()).toBeVisible();

  // Reloading preserves period=7d and compare=1.
  await page.reload();
  await expect(periodTabs.getByRole("tab", { name: "7 ngày" })).toHaveAttribute("aria-selected", "true");
  await expect(main.getByText(/^Kỳ trước:/).first()).toBeVisible();

  // At 390px viewport, Segmented is hidden, Select is shown, KPI previous-period lines wrap without clamping,
  // and there is zero horizontal overflow.
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(periodTabs).not.toBeVisible();
  await expect(periodSelect).toBeVisible();
  const scrollWidth = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(scrollWidth).toBeLessThanOrEqual(390);
  const clampedNotes = await main.getByText(/^Kỳ trước:/).evaluateAll((nodes) =>
    nodes.map((node) => {
      const style = getComputedStyle(node);
      return {
        text: node.textContent ?? "",
        lineClamp: style.webkitLineClamp,
        clippedY: node.scrollHeight - node.clientHeight,
        clippedX: node.scrollWidth - node.clientWidth,
      };
    }),
  );
  expect(clampedNotes.length).toBeGreaterThanOrEqual(3);
  for (const item of clampedNotes) {
    expect(item.lineClamp, `"${item.text}" should not be line-clamped at 390`).toBe("none");
    expect(item.clippedY, `"${item.text}" should not clip vertically at 390`).toBeLessThanOrEqual(1);
    expect(item.clippedX, `"${item.text}" should not clip horizontally at 390`).toBeLessThanOrEqual(1);
  }
});
