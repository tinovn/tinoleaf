// Product image upload against the real Shop server (Rust, or Go with E2E_SHOP=go): edit a product without
// an image, upload a PNG fixture, verify the staged preview renders with zero CSP errors, save, then verify
// the thumbnail on the product list table and the image on the product view page.
import { join } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { ADMIN_STATE } from "./fixtures/login";

test.use({ storageState: ADMIN_STATE });

const JSON_ACCEPT = { Accept: "application/json" };
const FIXTURE_PNG = join(import.meta.dirname, "fixtures", "product-sample.png");
const CSP_PATTERN = /content security policy|csp|refused to load/i;

interface ProductRows {
  data: Array<{ _key: string | number; name?: string; sku?: string }>;
}

async function expectImageLoaded(page: Page, selector: string) {
  const img = page.locator(selector).first();
  await expect(img).toBeVisible();
  await expect
    .poll(() =>
      img.evaluate((node: HTMLImageElement) => node.complete && node.naturalWidth > 0 && node.naturalHeight > 0),
    )
    .toBe(true);
  return img;
}

test("upload a product PNG on edit with zero CSP errors, save, and see it on the list and view pages", async ({
  page,
}) => {
  const cspConsoleErrors: string[] = [];
  const pageErrors: string[] = [];

  await page.addInitScript(() => {
    const win = window as unknown as { __cspViolations?: string[] };
    win.__cspViolations = [];
    document.addEventListener("securitypolicyviolation", (event) => {
      win.__cspViolations?.push(`${event.violatedDirective}: ${event.blockedURI}`);
    });
  });

  page.on("console", (message) => {
    const text = message.text();
    if (message.type() === "error" || CSP_PATTERN.test(text)) {
      cspConsoleErrors.push(`[${message.type()}] ${text}`);
    }
  });
  page.on("pageerror", (error) => {
    pageErrors.push(error.message);
  });

  // Pick a seeded product dynamically by SKU (no hardcoded database id).
  const lookup = await page.request.get("/admin/_rows/products?q=BK-0036", { headers: JSON_ACCEPT });
  expect(lookup.status()).toBe(200);
  const rows = (await lookup.json()) as ProductRows;
  const target = rows.data.find((row) => row.sku === "BK-0036");
  expect(target, "seeded product BK-0036 exists").toBeDefined();
  const key = String(target!._key);
  const name = target!.name ?? "BK-0036";

  await page.goto(`/admin/products/${key}/edit`);
  await expect(page.getByRole("textbox", { name: "Tên" })).toHaveValue(name);

  const fileInput = page.locator('input[type="file"][aria-label="Ảnh sản phẩm"]');
  const stagedRes = page.waitForResponse(
    (res) =>
      res.request().method() === "POST" && new URL(res.url()).pathname === "/admin/_uploads/products/image_path",
  );
  await fileInput.setInputFiles(FIXTURE_PNG);
  expect((await stagedRes).status()).toBe(200);

  // Staged preview renders immediately through same-origin /_uploads/ without CSP errors.
  await expectImageLoaded(page, 'img[src^="/admin/_uploads/"]');
  expect(cspConsoleErrors, "zero CSP or console errors during upload preview").toEqual([]);

  const savedRes = page.waitForResponse(
    (res) => res.request().method() === "PATCH" && new URL(res.url()).pathname === `/admin/_records/products/${key}`,
  );
  await page.getByRole("button", { name: "Lưu" }).click();
  expect((await savedRes).status()).toBe(200);
  await expect(page.getByText("Đã lưu thay đổi")).toBeVisible();

  // Product list table shows the saved thumbnail for this product through /_files/.
  const expectedFileSrc = `/admin/_files/products/${key}/image_path`;
  await page.goto("/admin/products?q=BK-0036");
  const table = page.getByRole("table", { name: "Danh sách sản phẩm" });
  await expect(table).toBeVisible();
  await expect(table).not.toHaveAttribute("aria-busy", "true");
  const row = table.locator("tbody tr", { hasText: name });
  await expect(row).toBeVisible();
  await expectImageLoaded(page, `table tbody img[src="${expectedFileSrc}"]`);

  // Product view page renders the saved image entry.
  await page.goto(`/admin/products/${key}`);
  await expect(page.getByRole("heading", { level: 1 })).toContainText(name);
  await expectImageLoaded(page, `main img[src="${expectedFileSrc}"]`);

  const violations = await page.evaluate(
    () => (window as unknown as { __cspViolations?: string[] }).__cspViolations ?? [],
  );
  expect(violations, "zero securitypolicyviolation events").toEqual([]);
  expect(cspConsoleErrors, "zero console errors across upload, list and view").toEqual([]);
  expect(pageErrors, "zero uncaught page errors").toEqual([]);
});
