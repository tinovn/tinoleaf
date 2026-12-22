// End-to-end Vietnam localization & PII masking checks against all 3 Shop servers (Rust, Go, PHP):
// 1. Create customer: invalid 10th check digit MST -> Vietnamese 422 error without echoing raw input;
//    fix to valid 0100109106 + "+84 90 123 4567" + "079 201 001234" -> 201 save.
// 2. Customer list: `_rows` JSON & table DOM show `090***4567` and `********1234` (raw values never sent);
//    masked CSV export keeps values masked; unmasked CSV export (`?unmasked=1`) reveals raw values;
//    Edit page restores full normalized `0901234567`, `0100109106`, `079201001234`.
// 3. Order View & Edit: MoneyEntry / MoneyInput Vietnamese money-in-words (`Năm trăm mười lăm nghìn đồng`),
//    DateEntry lunar date (`ÂL`), DateTimePicker calendar grid `[data-day-sub="true"]` lunar days + caption,
//    and zero horizontal overflow at 390px.
import { readFile } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";
import { ADMIN_STATE } from "./fixtures/login";

test.use({ storageState: ADMIN_STATE });

interface RowsPayload {
  data: Array<Record<string, unknown> & { _key: string | number }>;
}

async function waitTableReady(page: Page, caption: string) {
  const table = page.getByRole("table", { name: caption });
  await expect(table).toBeVisible();
  await expect(table).not.toHaveAttribute("aria-busy", "true");
  await expect(table.locator("tbody tr").first()).toBeVisible();
  return table;
}

test("validates VN tax code/ID/phone on server, masks customer list and default CSV, allows unmasked CSV, and loads raw values on Edit", async ({
  page,
}) => {
  await page.goto("/admin/customers/create");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();

  const uniqueEmail = `p12.vn.${Date.now()}@example.vn`;
  await page.getByRole("textbox", { name: "Tên" }).fill("Nguyễn Văn Kiểm Thử P12");
  await page.getByRole("textbox", { name: "Email" }).fill(uniqueEmail);
  await page.getByRole("textbox", { name: "Điện thoại" }).fill("+84 90 123 4567");
  await page.getByRole("textbox", { name: "Mã số thuế" }).fill("0100109109");
  await page.getByRole("textbox", { name: "Số căn cước" }).fill("079 201 001234");
  await page
    .getByRole("radiogroup", { name: "Hạng khách hàng" })
    .getByRole("radio", { name: /Thân thiết/ })
    .click();

  // 1. Submit invalid 10th check digit MST -> 422 Vietnamese error without echoing raw input.
  const createBtn = page.getByRole("button", { name: "Tạo khách hàng" });
  const badResPromise = page.waitForResponse(
    (res) => res.request().method() === "POST" && new URL(res.url()).pathname === "/admin/_records/customers",
  );
  await createBtn.click();
  const badRes = await badResPromise;
  expect(badRes.status()).toBe(422);
  const badJson = (await badRes.json()) as { errors?: Record<string, string[]> };
  const taxErr = badJson.errors?.tax_code?.[0] ?? "";
  expect(taxErr).toBe("Trường Mã số thuế không phải mã số thuế Việt Nam hợp lệ.");
  expect(taxErr).not.toContain("0100109109");
  await expect(page.getByRole("textbox", { name: "Mã số thuế" })).toHaveAttribute("aria-invalid", "true");
  await expect(page.getByText("Trường Mã số thuế không phải mã số thuế Việt Nam hợp lệ.")).toBeVisible();

  // Fix MST to valid 0100109106 -> save succeeds (201).
  await page.getByRole("textbox", { name: "Mã số thuế" }).fill("0100109106");
  const okResPromise = page.waitForResponse(
    (res) => res.request().method() === "POST" && new URL(res.url()).pathname === "/admin/_records/customers",
  );
  await createBtn.click();
  const okRes = await okResPromise;
  expect(okRes.status()).toBe(201);
  const createdKey = String(((await okRes.json()) as { key: string | number }).key);
  expect(createdKey).not.toBe("");

  // 2. Customer list: search for the created customer and verify _rows JSON & DOM are masked.
  await page.goto("/admin/customers");
  await waitTableReady(page, "Danh sách khách hàng");

  const searchRowsPromise = page.waitForResponse((res) => {
    const url = new URL(res.url());
    return url.pathname === "/admin/_rows/customers" && (url.searchParams.get("q") ?? "").includes("Kiểm Thử P12");
  });
  await page.getByRole("searchbox").fill("Nguyễn Văn Kiểm Thử P12");
  const searchRowsRes = await searchRowsPromise;
  expect(searchRowsRes.status()).toBe(200);
  const rawRowsBody = await searchRowsRes.text();
  expect(rawRowsBody).toContain("090***4567");
  expect(rawRowsBody).toContain("********1234");
  expect(rawRowsBody).not.toContain("0901234567");
  expect(rawRowsBody).not.toContain("079201001234");

  const table = page.getByRole("table", { name: "Danh sách khách hàng" });
  await expect(table).toContainText("090***4567");
  await expect(table).toContainText("********1234");

  // Default masked CSV download from the two-option dropdown menu.
  const exportBtn = page.getByRole("button", { name: "Xuất CSV", exact: true });
  await expect(exportBtn).toHaveAttribute("aria-haspopup", "menu");
  await exportBtn.click();

  const maskedDownloadPromise = page.waitForEvent("download");
  const maskedExportPromise = page.waitForResponse((res) => {
    const url = new URL(res.url());
    return url.pathname === "/admin/_export/customers" && !url.searchParams.has("unmasked");
  });
  await page.getByRole("menuitem", { name: "Xuất CSV (đã che dữ liệu nhạy cảm)" }).click();
  const [maskedDownload, maskedExportRes] = await Promise.all([maskedDownloadPromise, maskedExportPromise]);
  expect(maskedExportRes.status()).toBe(200);
  expect(maskedDownload.suggestedFilename()).toBe("khach-hang.csv");
  const maskedBytes = await readFile((await maskedDownload.path())!);
  expect(maskedBytes.subarray(0, 3)).toEqual(Buffer.from([0xef, 0xbb, 0xbf]));
  const maskedCsv = maskedBytes.subarray(3).toString("utf8");
  expect(maskedCsv).toContain("Khách,Điện thoại,Số căn cước,Hạng");
  expect(maskedCsv).toContain("090***4567");
  expect(maskedCsv).toContain("********1234");
  expect(maskedCsv).not.toContain("0901234567");
  expect(maskedCsv).not.toContain("079201001234");

  // Unmasked CSV download (`?unmasked=1`) for authorized admin.
  await exportBtn.click();
  const unmaskedDownloadPromise = page.waitForEvent("download");
  const unmaskedExportPromise = page.waitForResponse((res) => {
    const url = new URL(res.url());
    return url.pathname === "/admin/_export/customers" && url.searchParams.get("unmasked") === "1";
  });
  await page.getByRole("menuitem", { name: "Xuất CSV (dữ liệu gốc)" }).click();
  const [unmaskedDownload, unmaskedExportRes] = await Promise.all([unmaskedDownloadPromise, unmaskedExportPromise]);
  expect(unmaskedExportRes.status()).toBe(200);
  const unmaskedBytes = await readFile((await unmaskedDownload.path())!);
  const unmaskedCsv = unmaskedBytes.subarray(3).toString("utf8");
  expect(unmaskedCsv).toContain("0901234567");
  expect(unmaskedCsv).toContain("079201001234");

  // Edit page loads full normalized values from _records.
  await page.goto(`/admin/customers/${createdKey}/edit`);
  await expect(page.getByRole("textbox", { name: "Điện thoại" })).toHaveValue("0901234567");
  await expect(page.getByRole("textbox", { name: "Mã số thuế" })).toHaveValue("0100109106");
  await expect(page.getByRole("textbox", { name: "Số căn cước" })).toHaveValue("079201001234");

  // Clean up test record via Delete action on Edit page so seeded customer count stays 150.
  await page.getByRole("button", { name: "Xoá" }).click();
  const confirmDialog = page.getByRole("dialog", { name: "Xoá khách hàng?" });
  await expect(confirmDialog).toBeVisible();
  const delResPromise = page.waitForResponse(
    (res) =>
      res.request().method() === "DELETE" && new URL(res.url()).pathname === `/admin/_records/customers/${createdKey}`,
  );
  await confirmDialog.getByRole("button", { name: "Xoá" }).click();
  expect((await delResPromise).status()).toBe(204);
});

test("renders Vietnamese money in words and UTC+7 lunar dates on Order View and DateTimePicker popup without overflow at 390px", async ({
  page,
}) => {
  const ordersRes = await page.request.get("/admin/_rows/orders?q=10482", {
    headers: { Accept: "application/json" },
  });
  expect(ordersRes.status()).toBe(200);
  const orders = (await ordersRes.json()) as RowsPayload;
  const orderKey = String(orders.data[0]?._key ?? "");
  expect(orderKey, "seeded order 10482").not.toBe("");

  // 1. Order View page: MoneyEntry.in_words + DateEntry.lunar
  await page.goto(`/admin/orders/${orderKey}`);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(page.getByText("Năm trăm mười lăm nghìn đồng")).toBeVisible();
  await expect(page.getByText(/\b\d{2}\/\d{2}N? ÂL\b/)).toBeVisible();

  await page.setViewportSize({ width: 390, height: 844 });
  const viewOverflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(viewOverflow).toBeLessThanOrEqual(0);

  // 2. Order Edit page: MoneyInput live words + DateTimePicker lunar caption & calendar grid subtitles
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`/admin/orders/${orderKey}/edit`);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(page.getByText("Năm trăm mười lăm nghìn đồng")).toBeVisible();
  await expect(page.getByText(/^Âm lịch: Ngày \d{2} tháng \d{2}/)).toBeVisible();

  const placedInput = page.getByRole("textbox", { name: "Đặt lúc" });
  const pickerButton = placedInput.locator("xpath=..").locator('button[aria-haspopup="dialog"]');
  await pickerButton.click();

  const lunarSubs = page.locator('[data-day-sub="true"]');
  await expect(lunarSubs.first()).toBeVisible();
  expect(await lunarSubs.count()).toBeGreaterThan(20);
  await page.keyboard.press("Escape");

  // Re-open calendar picker at 390px mobile viewport and verify zero horizontal overflow.
  await page.setViewportSize({ width: 390, height: 844 });
  await pickerButton.click();
  await expect(lunarSubs.first()).toBeVisible();
  const mobileOverflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(mobileOverflow).toBeLessThanOrEqual(0);
});
