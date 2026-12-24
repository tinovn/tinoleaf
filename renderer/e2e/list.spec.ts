// Product list against the real Shop server: accentless search, IME composition safety, sorting by price,
// visibility and category filters, pagination and page size, and axe (WCAG 2.2 AA) in light and dark themes.
import { expect, test, type BrowserContext, type Locator, type Page } from "@playwright/test";
import { expectNoSideScroll, expectNoViolations } from "./fixtures/axe";
import { ADMIN_STATE, clickAccountTheme } from "./fixtures/login";

const RANGE_PATTERN = /(\d[\d.]*)–(\d[\d.]*) \/ (\d[\d.]*) sản phẩm/;

interface RowsPayload {
  data: Array<{ name?: string }>;
  total: number;
}

function productsTable(page: Page): Locator {
  return page.getByRole("table", { name: "Danh sách sản phẩm" });
}

async function openProducts(page: Page): Promise<Locator> {
  await page.goto("/admin/products");
  const table = productsTable(page);
  await expect(table).toBeVisible();
  await expect(table).not.toHaveAttribute("aria-busy", "true");
  await expect(table.locator("tbody tr").first()).toBeVisible();
  return table;
}

async function readRange(page: Page): Promise<{ text: string; from: number; to: number; total: number }> {
  const summary = page.getByText(RANGE_PATTERN);
  await expect(summary).toBeVisible();
  const text = ((await summary.textContent()) ?? "").trim();
  const match = RANGE_PATTERN.exec(text);
  expect(match, `range summary "${text}"`).not.toBeNull();
  const parse = (raw: string | undefined) => Number((raw ?? "").replace(/\./g, ""));
  return { text, from: parse(match?.[1]), to: parse(match?.[2]), total: parse(match?.[3]) };
}

async function columnIndex(table: Locator, label: string): Promise<number> {
  const headers = table.locator("thead th");
  const count = await headers.count();
  for (let i = 0; i < count; i += 1) {
    const text = ((await headers.nth(i).textContent()) ?? "").trim();
    if (text.startsWith(label)) return i;
  }
  throw new Error(`column "${label}" not found`);
}

async function readPrices(table: Locator, priceCol: number): Promise<number[]> {
  const rows = table.locator("tbody tr");
  const count = await rows.count();
  const prices: number[] = [];
  for (let i = 0; i < count; i += 1) {
    const text = ((await rows.nth(i).locator("td").nth(priceCol).textContent()) ?? "").trim();
    const digits = text.replace(/[^\d]/g, "");
    expect(digits, `price cell "${text}"`).not.toBe("");
    prices.push(Number(digits));
  }
  return prices;
}

async function dispatchCompositionInput(search: Locator, value: string, end = false) {
  await search.evaluate(
    (el: HTMLInputElement, args: { value: string; end: boolean }) => {
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
      setter?.call(el, args.value);
      el.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertCompositionText", data: args.value }));
      if (args.end) {
        el.dispatchEvent(new CompositionEvent("compositionend", { bubbles: true, data: args.value }));
      }
    },
    { value, end },
  );
}

test.describe.serial("product list", () => {
  // One context for the spec, signed in with the session of signed-in.setup.ts.
  let context: BrowserContext;

  test.beforeAll(async ({ browser }, testInfo) => {
    const { baseURL, locale, timezoneId, viewport } = testInfo.project.use;
    context = await browser.newContext({ baseURL, locale, timezoneId, viewport, storageState: ADMIN_STATE });
  });

  test.afterAll(async () => {
    await context.close();
  });

  test("accentless search finds the seeded cake, keeps q on the URL, and clearing restores the full list", async () => {
    const page = await context.newPage();
    try {
      const table = await openProducts(page);
      const before = await readRange(page);
      expect(before.total).toBeGreaterThanOrEqual(60);

      const search = page.getByRole("searchbox", { name: /Tìm không cần dấu/ });
      const searched = page.waitForResponse((res) => {
        const url = new URL(res.url());
        return url.pathname === "/admin/_rows/products" && url.searchParams.get("q") === "banh kem";
      });
      await search.fill("banh kem");
      const searchPayload = (await (await searched).json()) as RowsPayload;
      expect(searchPayload.total).toBeLessThan(before.total);

      await expect(table.locator("tbody tr")).toHaveCount(searchPayload.data.length);
      await expect(table.getByRole("cell", { name: "Bánh kem dâu 20 cm", exact: true })).toBeVisible();
      expect(new URL(page.url()).searchParams.get("q")).toBe("banh kem");
      const filtered = await readRange(page);
      expect(filtered.total).toBe(searchPayload.total);

      const restored = page.waitForResponse((res) => {
        const url = new URL(res.url());
        return url.pathname === "/admin/_rows/products" && !url.searchParams.get("q");
      });
      await page.getByRole("button", { name: "Xóa chữ tìm" }).click();
      expect((await restored).status()).toBe(200);

      await expect(search).toHaveValue("");
      expect(new URL(page.url()).searchParams.get("q")).toBeNull();
      await expect(page.getByText(before.text, { exact: true })).toBeVisible();
    } finally {
      await page.close();
    }
  });

  // The answer of a Rust app whose `Table::try_search_using` returned a `UserMessage`.
  test("a search that fails says so with a button to try again, not \"no results\"", async () => {
    const page = await context.newPage();
    const text = "Đang chuẩn bị bộ tìm. Thử lại sau ít phút.";
    let failing = true;
    try {
      await page.route(/\/admin\/_(rows|export)\/products\?/, (route) =>
        failing && new URL(route.request().url()).searchParams.get("q")
          ? route.fulfill({ status: 503, headers: { "X-Tinoleaf-User-Message": "1" }, json: { message: text } })
          : route.continue(),
      );
      for (const width of [1440, 390]) {
        failing = true;
        await page.setViewportSize({ width, height: 900 });
        const table = await openProducts(page);
        await page.getByRole("searchbox", { name: /Tìm không cần dấu/ }).fill("banh kem");
        await expect(page.getByText(text)).toBeVisible();
        await expect(page.getByText("Không có kết quả")).toHaveCount(0);
        await expect(page.getByRole("checkbox", { name: "Chọn hàng" })).toHaveCount(0);
        await expect(page.getByText(RANGE_PATTERN)).toHaveCount(0);
        await expectNoSideScroll(page, `tìm lỗi ${width}px`);
        await expectNoViolations(page, `tìm lỗi ${width}px`);
        if (process.env.SHOTS_DIR) await page.screenshot({ path: `${process.env.SHOTS_DIR}/tim-loi-${width}.png` });
        failing = false;
        await page.getByRole("button", { name: "Thử lại" }).click();
        await expect(table.locator("tbody tr").first()).toContainText(/\S/);
        await expect(page.getByText(text)).toHaveCount(0);
      }
    } finally {
      await page.close();
    }
  });

  test("IME composition sends no partial search and searches the finished word once", async () => {
    const page = await context.newPage();
    try {
      await openProducts(page);
      const search = page.getByRole("searchbox", { name: /Tìm không cần dấu/ });

      const asked: string[] = [];
      page.on("request", (req) => {
        const url = new URL(req.url());
        if (url.pathname !== "/admin/_rows/products") return;
        const q = url.searchParams.get("q");
        if (q) asked.push(q);
      });

      await search.focus();
      await search.evaluate((el: HTMLInputElement) => {
        el.dispatchEvent(new CompositionEvent("compositionstart", { bubbles: true }));
      });
      await dispatchCompositionInput(search, "ba");
      await page.waitForTimeout(450);
      await dispatchCompositionInput(search, "bá");
      await page.waitForTimeout(450);
      expect(asked, "no partial word reached _rows during composition").toEqual([]);

      const settled = page.waitForResponse((res) => {
        const url = new URL(res.url());
        return url.pathname === "/admin/_rows/products" && url.searchParams.get("q") === "bánh";
      });
      await dispatchCompositionInput(search, "bánh", true);
      expect((await settled).status()).toBe(200);
      await page.waitForTimeout(450);
      expect(asked, "only the finished word was searched once").toEqual(["bánh"]);
    } finally {
      await page.close();
    }
  });

  test("sorting by price orders rows ascending then descending", async () => {
    const page = await context.newPage();
    try {
      const table = await openProducts(page);
      const priceCol = await columnIndex(table, "Giá");
      const priceButton = table.getByRole("button", { name: /^Giá/ });
      const priceHeader = table.getByRole("columnheader", { name: /^Giá/ });

      const ascRes = page.waitForResponse((res) => {
        const url = new URL(res.url());
        return (
          url.pathname === "/admin/_rows/products" &&
          url.searchParams.get("sort") === "price" &&
          url.searchParams.get("dir") === "asc"
        );
      });
      await priceButton.click();
      const ascPayload = (await (await ascRes).json()) as RowsPayload;
      await expect(priceHeader).toHaveAttribute("aria-sort", "ascending");
      if (ascPayload.data[0]?.name) {
        await expect(table.locator("tbody tr").first()).toContainText(ascPayload.data[0].name);
      }

      const ascPrices = await readPrices(table, priceCol);
      expect(ascPrices.length).toBeGreaterThan(1);
      for (let i = 1; i < ascPrices.length; i += 1) {
        expect(ascPrices[i]!).toBeGreaterThanOrEqual(ascPrices[i - 1]!);
      }

      const descRes = page.waitForResponse((res) => {
        const url = new URL(res.url());
        return (
          url.pathname === "/admin/_rows/products" &&
          url.searchParams.get("sort") === "price" &&
          url.searchParams.get("dir") === "desc"
        );
      });
      await priceButton.click();
      const descPayload = (await (await descRes).json()) as RowsPayload;
      await expect(priceHeader).toHaveAttribute("aria-sort", "descending");
      if (descPayload.data[0]?.name) {
        await expect(table.locator("tbody tr").first()).toContainText(descPayload.data[0].name);
      }

      const descPrices = await readPrices(table, priceCol);
      expect(descPrices.length).toBeGreaterThan(1);
      for (let i = 1; i < descPrices.length; i += 1) {
        expect(descPrices[i]!).toBeLessThanOrEqual(descPrices[i - 1]!);
      }
      expect(descPrices[0]!).toBeGreaterThan(ascPrices[0]!);
    } finally {
      await page.close();
    }
  });

  test("visibility filter shows only hidden products and category filter narrows to that category", async () => {
    const page = await context.newPage();
    try {
      const table = await openProducts(page);
      const categoryCol = await columnIndex(table, "Danh mục");

      // Product list has 2+ select filters, so they collapse into the "Bộ lọc" popover.
      await page.getByRole("button", { name: "Bộ lọc", exact: true }).click();
      const filterDialog = page.getByRole("dialog", { name: "Bộ lọc" });
      await expect(filterDialog).toBeVisible();

      const categoryFilter = filterDialog.getByRole("combobox", { name: "Danh mục" });
      await expect(categoryFilter).toBeEnabled();

      const visibilityFilter = filterDialog.getByRole("combobox", { name: "Trên cửa hàng" });
      const hiddenRes = page.waitForResponse((res) => {
        const url = new URL(res.url());
        return url.pathname === "/admin/_rows/products" && url.searchParams.get("filter[is_visible]") === "false";
      });
      await visibilityFilter.selectOption({ label: "Đang ẩn" });
      const hiddenPayload = (await (await hiddenRes).json()) as RowsPayload;
      expect(hiddenPayload.data.length).toBeGreaterThanOrEqual(3);
      await expect(page.getByRole("button", { name: "Bộ lọc 1" })).toBeVisible();

      const hiddenRows = table.locator("tbody tr");
      await expect(hiddenRows).toHaveCount(hiddenPayload.data.length);
      for (let i = 0; i < hiddenPayload.data.length; i += 1) {
        await expect(hiddenRows.nth(i).getByRole("switch")).toHaveAttribute("aria-checked", "false");
      }

      const resetRes = page.waitForResponse((res) => {
        const url = new URL(res.url());
        return url.pathname === "/admin/_rows/products" && !url.searchParams.has("filter[is_visible]");
      });
      await filterDialog.getByRole("button", { name: "Xóa lọc" }).click();
      const resetPayload = (await (await resetRes).json()) as RowsPayload;
      await expect(table.locator("tbody tr")).toHaveCount(resetPayload.data.length);
      await expect(page.getByRole("button", { name: "Bộ lọc", exact: true })).toBeVisible();

      const categoryRes = page.waitForResponse((res) => {
        const url = new URL(res.url());
        return url.pathname === "/admin/_rows/products" && Boolean(url.searchParams.get("filter[category_id]"));
      });
      await categoryFilter.selectOption({ label: "Bánh kem" });
      const categoryPayload = (await (await categoryRes).json()) as RowsPayload;
      expect(categoryPayload.data.length).toBeGreaterThanOrEqual(10);

      const categoryRows = table.locator("tbody tr");
      await expect(categoryRows).toHaveCount(categoryPayload.data.length);
      for (let i = 0; i < categoryPayload.data.length; i += 1) {
        await expect(categoryRows.nth(i).locator("td").nth(categoryCol)).toHaveText("Bánh kem", { useInnerText: true });
      }
    } finally {
      await page.close();
    }
  });

  test("pagination moves to page 2 and changing rows per page agrees with the range text", async () => {
    const page = await context.newPage();
    try {
      const table = await openProducts(page);
      const page1 = await readRange(page);
      expect(page1.from).toBe(1);
      expect(page1.to).toBe(25);
      await expect(table.locator("tbody tr")).toHaveCount(page1.to - page1.from + 1);

      const page2Res = page.waitForResponse((res) => {
        const url = new URL(res.url());
        return url.pathname === "/admin/_rows/products" && url.searchParams.get("page") === "2";
      });
      await page.getByRole("button", { name: "Trang sau" }).click();
      expect((await page2Res).status()).toBe(200);
      expect(new URL(page.url()).searchParams.get("page")).toBe("2");

      const expectedPage2To = Math.min(50, page1.total);
      await expect(
        page.getByText(`26–${expectedPage2To.toLocaleString("vi-VN")} / ${page1.total.toLocaleString("vi-VN")} sản phẩm`),
      ).toBeVisible();
      const page2 = await readRange(page);
      expect(page2.from).toBe(26);
      expect(page2.to).toBe(expectedPage2To);
      expect(page2.total).toBe(page1.total);
      await expect(table.locator("tbody tr")).toHaveCount(page2.to - page2.from + 1);

      const perPageRes = page.waitForResponse((res) => {
        const url = new URL(res.url());
        return url.pathname === "/admin/_rows/products" && url.searchParams.get("per_page") === "10";
      });
      await page.getByRole("combobox", { name: "Số dòng mỗi trang" }).selectOption("10");
      expect((await perPageRes).status()).toBe(200);

      await expect(page.getByText(`1–10 / ${page1.total.toLocaleString("vi-VN")} sản phẩm`)).toBeVisible();
      const size10 = await readRange(page);
      expect(size10.from).toBe(1);
      expect(size10.to).toBe(10);
      expect(size10.total).toBe(page1.total);
      await expect(table.locator("tbody tr")).toHaveCount(10);
    } finally {
      await page.close();
    }
  });

  test("at 390 the Bộ lọc button opens a bottom sheet with all select filters and applies changes", async () => {
    const page = await context.newPage();
    try {
      await page.setViewportSize({ width: 390, height: 844 });
      await openProducts(page);

      const filterBar = page.getByRole("group", { name: /^Bộ lọc/ });
      await expect(filterBar.locator("select")).toHaveCount(0);
      await page.getByRole("button", { name: "Bộ lọc", exact: true }).click();

      const sheet = page.getByRole("dialog", { name: "Bộ lọc" });
      await expect(sheet).toBeVisible();
      await expect(sheet).toHaveAttribute("aria-modal", "true");
      await expect(sheet.getByRole("combobox", { name: "Danh mục" })).toBeEnabled();
      await expect(sheet.getByRole("combobox", { name: "Trên cửa hàng" })).toBeVisible();
      await expect(sheet.getByRole("combobox", { name: "Thùng rác" })).toBeVisible();

      await expectNoSideScroll(page, "tấm trượt bộ lọc sản phẩm 390px");
      await expectNoViolations(page, "tấm trượt bộ lọc sản phẩm 390px");

      const hiddenRes = page.waitForResponse((res) => {
        const url = new URL(res.url());
        return url.pathname === "/admin/_rows/products" && url.searchParams.get("filter[is_visible]") === "false";
      });
      await sheet.getByRole("combobox", { name: "Trên cửa hàng" }).selectOption({ label: "Đang ẩn" });
      expect((await hiddenRes).status()).toBe(200);
      expect(new URL(page.url()).searchParams.get("filter[is_visible]")).toBe("false");

      await sheet.getByRole("button", { name: "Đóng" }).click();
      await expect(sheet).toBeHidden();
      await expect(page.getByRole("button", { name: "Bộ lọc 1" })).toBeVisible();
    } finally {
      await page.close();
    }
  });

  test("product list passes axe in light and dark themes", async () => {
    const page = await context.newPage();
    try {
      await openProducts(page);
      await expect(page.getByRole("button", { name: "Bộ lọc", exact: true })).toBeVisible();

      await expect(page.locator("html")).not.toHaveAttribute("data-theme", "dark");
      await expectNoViolations(page, "danh sách sản phẩm sáng");

      await clickAccountTheme(page, "Chuyển sang giao diện tối");
      await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
      await expectNoViolations(page, "danh sách sản phẩm tối");
    } finally {
      await page.close();
    }
  });

  test("orders list searches accentlessly and sorts by belongs_to customer column", async () => {
    const page = await context.newPage();
    try {
      await page.goto("/admin/orders");
      const table = page.getByRole("table", { name: "Danh sách đơn hàng" });
      await expect(table).toBeVisible();
      await expect(table).not.toHaveAttribute("aria-busy", "true");
      await expect(table.locator("tbody tr").first()).toBeVisible();

      const customerCol = await columnIndex(table, "Khách hàng");
      const customerHeader = table.getByRole("columnheader", { name: /^Khách hàng/ });
      const customerButton = table.getByRole("button", { name: /^Khách hàng/ });
      await expect(customerButton).toBeVisible();

      // 1. Accentless search on belongs_to customer name ("nguyen" -> "Nguyễn").
      const search = page.getByRole("searchbox", { name: /Tìm không cần dấu/ });
      const searchRes = page.waitForResponse((res) => {
        const url = new URL(res.url());
        return url.pathname === "/admin/_rows/orders" && url.searchParams.get("q") === "nguyen";
      });
      await search.fill("nguyen");
      const searchPayload = (await (await searchRes).json()) as {
        data: Array<Record<string, unknown>>;
        total: number;
      };
      expect(searchPayload.total).toBeGreaterThan(0);
      expect(searchPayload.total).toBeLessThan(300);

      await expect(table.locator("tbody tr")).toHaveCount(searchPayload.data.length);
      const filteredRows = table.locator("tbody tr");
      for (let i = 0; i < searchPayload.data.length; i += 1) {
        await expect(filteredRows.nth(i).locator("td").nth(customerCol)).toContainText(/Nguyễn/i);
      }

      // Clear search and sort by belongs_to column "Khách hàng" ASC then DESC.
      const clearRes = page.waitForResponse((res) => {
        const url = new URL(res.url());
        return url.pathname === "/admin/_rows/orders" && !url.searchParams.get("q");
      });
      await page.getByRole("button", { name: "Xóa chữ tìm" }).click();
      expect((await clearRes).status()).toBe(200);

      const ascRes = page.waitForResponse((res) => {
        const url = new URL(res.url());
        return (
          url.pathname === "/admin/_rows/orders" &&
          url.searchParams.get("sort") === "customer.name" &&
          url.searchParams.get("dir") === "asc"
        );
      });
      await customerButton.click();
      const ascPayload = (await (await ascRes).json()) as { data: Array<Record<string, unknown>> };
      await expect(customerHeader).toHaveAttribute("aria-sort", "ascending");
      const firstAscCustomer = String(ascPayload.data[0]?.["customer.name"] ?? "");
      expect(firstAscCustomer).not.toBe("");
      await expect(table.locator("tbody tr").first().locator("td").nth(customerCol)).toHaveText(firstAscCustomer, {
        useInnerText: true,
      });

      const descRes = page.waitForResponse((res) => {
        const url = new URL(res.url());
        return (
          url.pathname === "/admin/_rows/orders" &&
          url.searchParams.get("sort") === "customer.name" &&
          url.searchParams.get("dir") === "desc"
        );
      });
      await customerButton.click();
      const descPayload = (await (await descRes).json()) as { data: Array<Record<string, unknown>> };
      await expect(customerHeader).toHaveAttribute("aria-sort", "descending");
      const firstDescCustomer = String(descPayload.data[0]?.["customer.name"] ?? "");
      expect(firstDescCustomer).not.toBe("");
      expect(firstDescCustomer).not.toBe(firstAscCustomer);
      await expect(table.locator("tbody tr").first().locator("td").nth(customerCol)).toHaveText(firstDescCustomer, {
        useInnerText: true,
      });
    } finally {
      await page.close();
    }
  });
});
