// "Forgot password?" against the real Shop: the link on the login page, the email Shop writes to its log (Shop runs
// with MAIL_MAILER=log; scripts/e2e.sh names the file in E2E_MAIL_LOG), the token dropped from the address bar, the
// new password, and a sign-in with it. It uses the second administrator, whose sessions a reset ends, and gives the
// account its old password back on the profile page, so the other specs keep signing in with SHOP_ADMIN_PASSWORD.
// No HTTP endpoint shows the link: it is read from the log file on disk.
import { randomBytes } from "node:crypto";
import { existsSync, readFileSync, statSync } from "node:fs";
import { expect, test } from "@playwright/test";
import { ADMIN_2, signIn } from "./fixtures/login";

const PORT = Number(process.env.E2E_PORT ?? 3600);
const MAIL_LOG = process.env.E2E_MAIL_LOG ?? "";

const logSize = () => (existsSync(MAIL_LOG) ? statSync(MAIL_LOG).size : 0);

/** The reset link for `email` written to the log after byte `from`. Encoded "&" (\u0026) is read as "&". */
function linkIn(from: number, email: string): string | null {
  if (!existsSync(MAIL_LOG)) return null;
  const added = readFileSync(MAIL_LOG).subarray(from).toString("utf8").replaceAll("\\u0026", "&");
  const pattern = /https?:\/\/[^\s"'\\]+\/admin\/reset-password\?token=[A-Za-z0-9_-]{43}&email=[A-Za-z0-9._~%-]+/g;
  const links = [...added.matchAll(pattern)].map((m) => m[0]);
  return links.findLast((link) => link.endsWith(`&email=${encodeURIComponent(email)}`)) ?? null;
}

test("forgot password sends a link that sets a new password, then the new password signs in", async ({ page }) => {
  expect(MAIL_LOG, "E2E_MAIL_LOG is set by scripts/e2e.sh").not.toBe("");
  expect(ADMIN_2.password.length, "SHOP_ADMIN_PASSWORD is set").toBeGreaterThanOrEqual(12);
  const fresh = `e2e-moi-${randomBytes(8).toString("hex")}`;

  await page.goto("/admin/login");
  await page.getByRole("link", { name: "Quên mật khẩu?" }).click();
  await expect(page).toHaveURL(/\/admin\/forgot-password$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Khôi phục mật khẩu");

  const from = logSize();
  await page.getByLabel("Email").fill(ADMIN_2.email);
  const asked = page.waitForResponse((r) => new URL(r.url()).pathname === "/admin/_forgot-password");
  await page.getByRole("button", { name: "Gửi liên kết đặt lại" }).click();
  expect((await asked).status()).toBe(200);
  await expect(page.getByRole("status").filter({ hasText: "liên kết đặt lại mật khẩu đã được gửi" })).toBeVisible();

  await expect.poll(() => linkIn(from, ADMIN_2.email), { timeout: 15_000 }).not.toBeNull();
  const link = linkIn(from, ADMIN_2.email) ?? "";
  // Built from APP_URL, never from the request's Host.
  expect(link.startsWith(`http://127.0.0.1:${PORT}/admin/reset-password?token=`)).toBe(true);

  await page.goto(link);
  // The token is read once and leaves the address bar and the history.
  await expect(page).toHaveURL(/\/admin\/reset-password$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Đặt mật khẩu mới");
  await page.getByLabel("Mật khẩu mới", { exact: true }).fill(fresh);
  await page.getByLabel("Nhập lại mật khẩu mới").fill(fresh);
  const reset = page.waitForResponse((r) => new URL(r.url()).pathname === "/admin/_reset-password");
  await page.getByRole("button", { name: "Đặt lại mật khẩu" }).click();
  expect((await reset).status()).toBe(200);
  // Never signed in by the reset: the login page.
  await expect(page).toHaveURL(/\/admin\/login$/);
  await expect(page.getByText("Đã đặt lại mật khẩu. Đăng nhập bằng mật khẩu mới.")).toBeVisible();

  await signIn(page, { email: ADMIN_2.email, password: fresh });

  // The old password back, for the specs that sign in as this account.
  await page.goto("/admin/profile");
  await page.getByLabel("Mật khẩu hiện tại").fill(fresh);
  await page.getByLabel("Mật khẩu mới", { exact: true }).fill(ADMIN_2.password);
  await page.getByLabel("Nhập lại mật khẩu mới").fill(ADMIN_2.password);
  const restored = page.waitForResponse((r) => new URL(r.url()).pathname === "/admin/_profile/password");
  await page.getByRole("button", { name: "Đổi mật khẩu" }).click();
  expect((await restored).status()).toBe(204);
});
