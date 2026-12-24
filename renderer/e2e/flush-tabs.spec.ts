// One bar for a whole group of page tabs (`Panel::flush_tabs`, schema/v1 1.24), on real Shop pages. Shop does not turn it
// on, so the answers of `_schema` are changed on their way: pages of each kind join one group, one fills the frame.
// - The first tab keeps its place to the pixel on every page of the group, also while the next page loads and while the
//   open one scrolls; a table starts 16 px below the bar.
// - The same bar at 390 px, without scrolling sideways.
// - Without the option the row changes its place between these pages, so the measurement notices a jump.
import { expect, test, type Page } from "@playwright/test";
import { expectNoSideScroll, expectNoViolations } from "./fixtures/axe";
import { ADMIN_STATE } from "./fixtures/login";

test.use({ storageState: ADMIN_STATE });

const GROUP = {
  slug: "thu-dai-the",
  label: "Dải thẻ",
  layout: "tabs",
  sections: [
    {
      items: [
        { label: "Vận hành ca", page: "shift-ops" },
        { label: "Đơn hàng", page: "orders" },
        { label: "Sản phẩm", page: "products" },
        { label: "Giao hàng", page: "delivering" },
      ],
    },
  ],
};

async function group(page: Page, flush: boolean) {
  await page.route(/\/admin\/_schema\?/, async (route) => {
    const id = new URL(route.request().url()).searchParams.get("page") ?? "";
    const response = await route.fetch();
    if (!GROUP.sections[0]!.items.some((item) => item.page === id.split("/")[0])) return route.fulfill({ response });
    const body = await response.json();
    body.cluster = GROUP;
    if (flush) body.panel.flush_tabs = true;
    if (id === "shift-ops") body.page.layout = "full";
    // Long enough to see what stands in for the page.
    await new Promise((done) => setTimeout(done, 250));
    await route.fulfill({ response, json: body });
  });
}

/** Where the text of the first tab stands, however far the row itself is scrolled. */
const place = (page: Page) =>
  page.evaluate(() => {
    const row = document.querySelector('[role="tablist"][aria-label="Dải thẻ"]');
    const tab = row?.querySelector('[role="tab"]');
    if (!row || !tab) return null;
    const range = document.createRange();
    range.selectNodeContents(tab);
    const { left, top } = range.getBoundingClientRect();
    return `${left + row.scrollLeft},${top}`;
  });

/** Every place the first tab takes, frame by frame, until `stop`. */
async function watch(page: Page) {
  await page.evaluate(() => {
    const seen = new Set<string>();
    const state = window as unknown as { tabPlaces: Set<string>; tabWatch: number };
    state.tabPlaces = seen;
    const look = () => {
      const row = document.querySelector('[role="tablist"][aria-label="Dải thẻ"]');
      const tab = row?.querySelector('[role="tab"]');
      if (row && tab) {
        const range = document.createRange();
        range.selectNodeContents(tab);
        const { left, top } = range.getBoundingClientRect();
        seen.add(`${left + row.scrollLeft},${top}`);
      } else {
        seen.add("no row");
      }
      state.tabWatch = requestAnimationFrame(look);
    };
    look();
  });
  return () =>
    page.evaluate(() => {
      const state = window as unknown as { tabPlaces: Set<string>; tabWatch: number };
      cancelAnimationFrame(state.tabWatch);
      return [...state.tabPlaces];
    });
}

const tab = (page: Page, name: string) =>
  page.getByRole("tablist", { name: "Dải thẻ" }).getByRole("tab", { name: new RegExp(`^${name}`) });

/** A full page, a table, an ordinary page of the app, a table again, then a form, a record, and an edit page. */
async function visit(page: Page, onPage: (name: string) => Promise<void>) {
  const main = page.getByRole("main");
  await page.goto("/admin/shift-ops");
  await expect(main.getByText("Đơn mới trong ca", { exact: true })).toBeVisible();
  const stop = await watch(page);
  await onPage("day-khung");
  await tab(page, "Đơn hàng").click();
  await expect(main.getByRole("table").locator("tbody tr").first()).toContainText(/\d{5}/);
  await onPage("bang");
  await tab(page, "Giao hàng").click();
  await expect(main.getByRole("heading", { level: 1 })).toHaveCount(1);
  await expect(page).toHaveURL(/\/admin\/delivering$/);
  await onPage("trang-thuong");
  await tab(page, "Sản phẩm").click();
  await expect(main.getByRole("table").locator("tbody tr").first()).toContainText(/\S/);
  await main.getByRole("button", { name: "Tạo sản phẩm" }).click();
  await expect(page).toHaveURL(/\/admin\/products\/create$/);
  await expect(main.getByRole("textbox", { name: /^Tên/ }).first()).toBeVisible();
  await onPage("tao");
  await tab(page, "Đơn hàng").click();
  await expect(main.getByRole("table").locator("tbody tr").first()).toContainText(/\d{5}/);
  return stop;
}

for (const width of [1440, 1200]) {
  test(`keeps the first tab in place on every page of the group at ${width} px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await group(page, true);
    const stop = await visit(page, async () => undefined);
    const home = await place(page);

    // 16 px between the bar and the table, which scrolls under the bar.
    const panel = page.getByRole("tabpanel", { name: /^Đơn hàng/ });
    const gap = await panel.evaluate((node) => {
      const tops = [...node.firstElementChild!.querySelectorAll("*")]
        .map((element) => element.getBoundingClientRect())
        .filter((box) => box.width > 1 && box.height > 1)
        .map((box) => box.top);
      return Math.min(...tops) - node.getBoundingClientRect().top;
    });
    expect(gap).toBe(16);
    expect(await panel.evaluate((node) => ((node.scrollTop = 400), node.scrollTop))).toBeGreaterThan(100);
    expect(await place(page)).toBe(home);
    // The next page starts at its top.
    await tab(page, "Sản phẩm").click();
    const products = page.getByRole("tabpanel", { name: /^Sản phẩm/ });
    await expect(products.getByRole("table").locator("tbody tr").first()).toContainText(/\S/);
    expect(await products.evaluate((node) => node.scrollTop)).toBe(0);

    await expectNoViolations(page, `dải thẻ sát mép ${width}px`);

    // So does a record opened from a scrolled list.
    await products.evaluate((node) => (node.scrollTop = 300));
    await products.getByRole("table").locator("tbody tr").nth(8).locator("td").nth(1).click();
    await expect(page.getByRole("main").getByRole("link", { name: "Sửa", exact: true })).toBeVisible();
    expect(await products.evaluate((node) => node.scrollTop)).toBe(0);
    expect(await stop()).toEqual([home]);

    // Pages of one record, opened by their address.
    const { data } = (await (await page.request.get("/admin/_rows/products")).json()) as { data: Array<{ _key: string }> };
    for (const path of [`products/${data[0]!._key}`, `products/${data[0]!._key}/edit`]) {
      await page.goto(`/admin/${path}`);
      await expect(tab(page, "Sản phẩm")).toHaveAttribute("aria-selected", "true");
      await expect(page.getByRole("main").getByRole("heading", { level: 1 })).toBeVisible();
      expect(await place(page), path).toBe(home);
    }
    // The floating save bar of a long form stays at the bottom of what is seen.
    await page.getByRole("textbox", { name: "Tên" }).fill("Bánh thử dải thẻ");
    await expect(page.getByRole("button", { name: "Lưu", exact: true }).first()).toBeInViewport({ ratio: 1 });
  });
}

test("is the same bar at 390 px, without scrolling sideways", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await group(page, true);
  const stop = await visit(page, (name) => expectNoSideScroll(page, name));
  expect(await stop()).toEqual([await place(page)]);
});

test("measures the jump of the row without the option", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 800 });
  await group(page, false);
  const stop = await visit(page, async () => undefined);
  expect((await stop()).length).toBeGreaterThan(1);
});
