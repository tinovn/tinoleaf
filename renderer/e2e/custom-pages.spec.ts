// Custom page ("Vận hành ca", `/admin/shift-ops`, `kind = "custom"`) against the real Shop server
// (`E2E_SHOP=rust`, `go`, and `php`):
// - Opens via the sidebar "Vận hành ca" item under "Bán hàng", highlighting it as active (`aria-current="page"`).
// - Renders the three shift KPI figures, the embedded "Đơn chờ xác nhận" table of waiting orders, and runs the
//   "Nhắc bếp nhận đơn" header action with a toast.
// - Fills and saves the standalone "Sổ bàn giao ca" form, reloads the page, and confirms the saved shift & note persist.
// - Passes axe (WCAG 2.2 AA) in light and dark modes with zero horizontal overflow at 1440 px and 390 px.
import { expect, test } from "@playwright/test";
import { expectNoSideScroll, expectNoViolations } from "./fixtures/axe";
import { ADMIN_STATE, clickAccountTheme } from "./fixtures/login";

test.use({ storageState: ADMIN_STATE });

const SHIFT_KPI_LABELS = ["Đơn mới trong ca", "Tồn kho sắp hết", "Doanh thu hôm nay"] as const;

test("opens Vận hành ca from the sidebar, shows KPIs and waiting orders, runs header action, persists handover note across reload, and passes axe", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/admin");

  const mainNav = page.getByRole("navigation", { name: "Menu chính" });
  const shiftOpsLink = mainNav.getByRole("link", { name: /Vận hành ca/ });
  await expect(shiftOpsLink).toBeVisible();
  await expect(shiftOpsLink).toHaveAttribute("href", "/admin/shift-ops");

  await shiftOpsLink.click();
  await expect(page).toHaveURL(/\/admin\/shift-ops$/);
  await expect(shiftOpsLink).toHaveAttribute("aria-current", "page");

  const main = page.getByRole("main");
  await expect(main.getByRole("heading", { level: 1, name: "Vận hành ca" })).toBeVisible();
  await expect(main.getByText("Đơn cần xử lý ngay trong ca và sổ bàn giao giữa các ca trực.")).toBeVisible();

  // 1. Shift KPI figures load numeric values.
  for (const label of SHIFT_KPI_LABELS) {
    const labelNode = main.getByText(label, { exact: true });
    await expect(labelNode).toBeVisible();
    const valueNode = labelNode.locator("xpath=following-sibling::p[1]");
    await expect(valueNode).toBeVisible();
    await expect(valueNode).toHaveText(/\d/);
  }

  // 2. Embedded resource-backed PageTable loads waiting orders.
  const urgentTable = main.getByRole("table", { name: "Đơn chờ xác nhận" });
  await expect(urgentTable).toBeVisible();
  await expect(urgentTable).not.toHaveAttribute("aria-busy", "true");
  await expect(urgentTable.locator("tbody tr").first()).toContainText(/\S/);

  // 3. Standalone PageForm finishes loading before running axe.
  const handoverForm = main.getByRole("form", { name: "Sổ bàn giao ca" });
  await expect(handoverForm).toBeVisible();
  const shiftSelect = handoverForm.getByLabel(/Ca trực/);
  const noteInput = handoverForm.getByLabel(/Nội dung bàn giao/);
  await expect(shiftSelect).toBeVisible();
  await expect(noteInput).toBeVisible();

  await expectNoSideScroll(page, "vận hành ca 1440px");
  await expectNoViolations(page, "vận hành ca 1440 sáng");

  // 4. Custom header action posts to `/admin/_pages/shift-ops/_actions/ping-kitchen` and shows toast.
  const pingResponse = page.waitForResponse(
    (res) =>
      res.request().method() === "POST" &&
      new URL(res.url()).pathname === "/admin/_pages/shift-ops/_actions/ping-kitchen",
  );
  await main.getByRole("button", { name: "Nhắc bếp nhận đơn" }).click();
  expect((await pingResponse).status()).toBe(200);
  await expect(page.getByText("Đã gửi nhắc nhở tới quầy bếp")).toBeVisible();

  // 5. Fill and save standalone handover form via PUT `/admin/_pages/shift-ops/_forms/handover-note`.
  const handoverText = "Đã kiểm kho lạnh và bàn giao 2 khay bánh sừng bò cho ca tối.";
  await shiftSelect.selectOption("evening");
  await noteInput.fill(handoverText);

  const saveResponse = page.waitForResponse(
    (res) =>
      res.request().method() === "PUT" &&
      new URL(res.url()).pathname === "/admin/_pages/shift-ops/_forms/handover-note",
  );
  await handoverForm.getByRole("button", { name: "Lưu bàn giao" }).click();
  expect((await saveResponse).status()).toBe(200);
  await expect(page.getByText("Đã lưu sổ bàn giao ca")).toBeVisible();

  // 6. Reload `/admin/shift-ops` and verify saved values persist from server cache.
  const reloadFormResponse = page.waitForResponse(
    (res) =>
      res.request().method() === "GET" &&
      new URL(res.url()).pathname === "/admin/_pages/shift-ops/_forms/handover-note",
  );
  await page.reload();
  expect((await reloadFormResponse).status()).toBe(200);

  const reloadedForm = page.getByRole("main").getByRole("form", { name: "Sổ bàn giao ca" });
  await expect(reloadedForm.getByLabel(/Ca trực/)).toHaveValue("evening");
  await expect(reloadedForm.getByLabel(/Nội dung bàn giao/)).toHaveValue(handoverText);

  // 7. Dark mode axe check + 390 px mobile no-side-scroll check.
  await clickAccountTheme(page, "Chuyển sang giao diện tối");
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await expectNoViolations(page, "vận hành ca 1440 tối");

  await page.setViewportSize({ width: 390, height: 844 });
  await expectNoSideScroll(page, "vận hành ca 390px");
});
