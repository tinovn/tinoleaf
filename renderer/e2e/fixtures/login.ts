// Accounts of shop:demo-users: two administrators, kitchen staff who open only /warehouse and one user who may
// not open a panel, all with the password in SHOP_ADMIN_PASSWORD (scripts/e2e.sh makes one per run).
import { join } from "node:path";
import { expect, type Page } from "@playwright/test";

const password = process.env.SHOP_ADMIN_PASSWORD ?? "";

export const ADMIN = { email: "admin@example.com", password };
export const ADMIN_2 = { email: "admin2@example.com", password };
export const USER = { email: "user@example.com", password };
/** Kitchen and stock staff: the Bếp & Kho panel at /warehouse only. */
export const KITCHEN = { email: "kho@example.com", password };

/** Session of ADMIN saved by signed-in.setup.ts; `test.use({ storageState: ADMIN_STATE })` starts signed in. */
export const ADMIN_STATE = join(import.meta.dirname, "..", ".auth", "admin.json");

export interface Account {
  email: string;
  password: string;
}

/** Fills the sign-in form of /admin/login, sends it and returns the server's answer to `_login`. */
export async function submitLogin(page: Page, account: Account, options: { remember?: boolean } = {}) {
  if (!new URL(page.url()).pathname.endsWith("/admin/login")) await page.goto("/admin/login");
  await page.getByLabel("Email").fill(account.email);
  await page.getByLabel("Mật khẩu").fill(account.password);
  if (options.remember) await page.getByRole("checkbox", { name: "Ghi nhớ đăng nhập" }).check();
  const answer = page.waitForResponse((r) => new URL(r.url()).pathname === "/admin/_login");
  await page.getByRole("button", { name: "Đăng nhập" }).click();
  return answer;
}

/** Signs in and waits for the panel to show. */
export async function signIn(page: Page, account: Account = ADMIN) {
  expect(account.password.length, "SHOP_ADMIN_PASSWORD is set").toBeGreaterThanOrEqual(12);
  await submitLogin(page, account);
  await expect(page).not.toHaveURL(/\/admin\/login/);
  await expect(page.getByRole("button", { name: /^Tài khoản/ })).toBeVisible();
}

/** Signs out from the account menu of the top bar. */
export async function signOut(page: Page) {
  await page.getByRole("button", { name: /^Tài khoản/ }).click();
  await page.getByRole("menuitem", { name: "Đăng xuất" }).click();
  await expect(page).toHaveURL(/\/admin\/login/);
}

/** Toggles light/dark mode through the account menu (used on panels with `compact_topbar`). */
export async function clickAccountTheme(
  page: Page,
  itemName: "Chuyển sang giao diện tối" | "Chuyển sang giao diện sáng",
) {
  await page.getByRole("button", { name: /^(Tài khoản|Account)/ }).click();
  await page.getByRole("menuitem", { name: itemName }).click();
}
