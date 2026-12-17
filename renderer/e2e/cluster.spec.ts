// Menu cluster navigation against the real Shop server (Rust, or Go with E2E_SHOP=go):
// Shop's admin panel groups "Hàng hoá: Danh mục" (`categories`) and "Cửa hàng: Nhân viên" (`staff`) under the
// "Cài đặt" (`cai-dat`) cluster; "Nhãn" stays hidden from navigation.
// Verifies: sidebar shows "Cài đặt" without "Danh mục"/"Nhãn"/"Nhân viên", clicking "Cài đặt" redirects to Danh mục
// with a two-section left sub-navigation and active sidebar item, switching to Nhân viên updates breadcrumbs and
// active state, opening `/admin/cai-dat` directly redirects to Danh mục, 390 px uses a compact select with no side
// scroll, and axe (WCAG 2.2 AA) passes cleanly.
import { expect, test } from "@playwright/test";
import { expectNoSideScroll, expectNoViolations } from "./fixtures/axe";
import { ADMIN_STATE } from "./fixtures/login";

test.use({ storageState: ADMIN_STATE });

test("sidebar shows Cài đặt, opens Danh mục with two-section sub-nav, switches to Nhân viên, and passes axe", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/admin");

  const mainNav = page.getByRole("navigation", { name: "Menu chính" });
  const settingsItem = mainNav.getByRole("link", { name: "Cài đặt", exact: true });
  await expect(settingsItem).toBeVisible();
  await expect(settingsItem).toHaveAttribute("href", "/admin/cai-dat");
  await expect(mainNav.getByRole("link", { name: "Danh mục", exact: true })).toHaveCount(0);
  await expect(mainNav.getByRole("link", { name: "Nhãn", exact: true })).toHaveCount(0);
  await expect(mainNav.getByRole("link", { name: "Nhân viên", exact: true })).toHaveCount(0);

  // Clicking "Cài đặt" navigates through the cluster root to Danh mục.
  await settingsItem.click();
  await expect(page).toHaveURL(/\/admin\/categories$/);
  const categoriesTable = page.getByRole("table", { name: "Danh sách danh mục" });
  await expect(categoriesTable).toBeVisible();
  await expect(categoriesTable).not.toHaveAttribute("aria-busy", "true");
  await expect(settingsItem).toHaveAttribute("aria-current", "page");

  // Two-column sub-navigation shows both sections and marks Danh mục active.
  const clusterNav = page.getByRole("navigation", { name: "Cài đặt" });
  await expect(clusterNav).toBeVisible();
  await expect(clusterNav.getByText("Hàng hoá", { exact: true })).toBeVisible();
  await expect(clusterNav.getByText("Cửa hàng", { exact: true })).toBeVisible();
  const categoriesLink = clusterNav.getByRole("link", { name: "Danh mục", exact: true });
  const staffLink = clusterNav.getByRole("link", { name: "Nhân viên", exact: true });
  await expect(categoriesLink).toBeVisible();
  await expect(categoriesLink).toHaveAttribute("aria-current", "page");
  await expect(staffLink).toBeVisible();
  await expect(staffLink).not.toHaveAttribute("aria-current", "page");

  const crumbs = page.getByRole("navigation", { name: "Vị trí trang" });
  await expect(crumbs.getByRole("link", { name: "Cài đặt", exact: true })).toHaveAttribute("href", "/admin/cai-dat");
  await expect(crumbs.getByText("Danh mục", { exact: true })).toHaveAttribute("aria-current", "page");

  await expectNoSideScroll(page, "nhóm menu Cài đặt 1440px");
  await expectNoViolations(page, "nhóm menu Cài đặt 1440 sáng");

  // Switching to Nhân viên via the cluster sub-navigation keeps Cài đặt active in the sidebar and breadcrumbs.
  await staffLink.click();
  await expect(page).toHaveURL(/\/admin\/staff$/);
  const staffTable = page.getByRole("table", { name: "Danh sách nhân viên" });
  await expect(staffTable).toBeVisible();
  await expect(staffTable).not.toHaveAttribute("aria-busy", "true");
  await expect(settingsItem).toHaveAttribute("aria-current", "page");
  await expect(staffLink).toHaveAttribute("aria-current", "page");
  await expect(categoriesLink).not.toHaveAttribute("aria-current", "page");
  await expect(crumbs.getByRole("link", { name: "Cài đặt", exact: true })).toHaveAttribute("href", "/admin/cai-dat");
  await expect(crumbs.getByText("Nhân viên", { exact: true })).toHaveAttribute("aria-current", "page");

  await page.getByRole("button", { name: "Chuyển sang giao diện tối" }).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await expectNoViolations(page, "nhóm menu Cài đặt 1440 tối");
});

test("opening /admin/cai-dat directly redirects to Danh mục", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/admin/cai-dat");
  await expect(page).toHaveURL(/\/admin\/categories$/);
  await expect(page.getByRole("heading", { level: 1, name: "Danh mục" })).toBeVisible();
  const clusterNav = page.getByRole("navigation", { name: "Cài đặt" });
  await expect(clusterNav.getByRole("link", { name: "Danh mục", exact: true })).toHaveAttribute("aria-current", "page");
});

test("at 390 the cluster shows a compact select instead of the left column without horizontal overflow", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/admin/categories");
  const categoriesTable = page.getByRole("table", { name: "Danh sách danh mục" });
  await expect(categoriesTable).toBeVisible();
  await expect(categoriesTable).not.toHaveAttribute("aria-busy", "true");

  const clusterNav = page.getByRole("navigation", { name: "Cài đặt" });
  const select = clusterNav.getByRole("combobox", { name: "Mục trong Cài đặt" });
  await expect(select).toBeVisible();
  await expect(select).toHaveValue("categories");
  await expect(clusterNav.getByRole("link", { name: "Nhân viên", exact: true })).toBeHidden();

  await expectNoSideScroll(page, "nhóm menu Cài đặt 390px");
  await expectNoViolations(page, "nhóm menu Cài đặt 390 sáng");

  await select.selectOption("staff");
  await expect(page).toHaveURL(/\/admin\/staff$/);
  const staffTable = page.getByRole("table", { name: "Danh sách nhân viên" });
  await expect(staffTable).toBeVisible();
  await expect(staffTable).not.toHaveAttribute("aria-busy", "true");
  await expect(select).toHaveValue("staff");
  await expectNoSideScroll(page, "nhân viên trong nhóm menu 390px");
});
