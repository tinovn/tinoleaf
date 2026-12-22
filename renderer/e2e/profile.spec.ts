// The profile page against the real server: kitchen staff turn on two-step sign-in with a code computed from the
// secret the dialog shows, sign in again through the code step, then turn it off. It runs on the Bếp & Kho
// panel at /warehouse, whose sign-in counter is its own: the /admin specs already use most of the 20 sign-ins
// per IP address in 15 minutes.
import { createHmac } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import { expectNoSideScroll, expectNoViolations } from "./fixtures/axe";
import { KITCHEN } from "./fixtures/login";

/** The RFC 6238 code of a base32 secret: SHA-1, 6 digits, 30-second steps, as the server checks it. */
function totp(secret: string, at = Date.now()) {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  const bits = [...secret.replace(/[\s=]/g, "").toUpperCase()]
    .map((ch) => alphabet.indexOf(ch).toString(2).padStart(5, "0"))
    .join("");
  const key = Buffer.from((bits.match(/.{8}/g) ?? []).map((byte) => Number.parseInt(byte, 2)));
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(at / 30_000)));
  const hash = createHmac("sha1", key).update(counter).digest();
  const offset = hash.readUInt8(hash.length - 1) & 15;
  return String((hash.readUInt32BE(offset) & 0x7fffffff) % 1_000_000).padStart(6, "0");
}

/** Waits for the next 30-second step: the server takes each step's code once. */
async function nextStep(page: Page) {
  await page.waitForTimeout(30_000 - (Date.now() % 30_000) + 500);
}

async function typeCode(page: Page, code: string) {
  await page.getByRole("group", { name: "Mã 6 số từ ứng dụng xác thực" }).getByRole("textbox").first().click();
  await page.keyboard.type(code);
}

async function askedForPassword(page: Page, button: string) {
  await page.getByRole("button", { name: button }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Mật khẩu hiện tại").fill(KITCHEN.password);
  await dialog.getByLabel("Mật khẩu hiện tại").press("Enter");
}

async function signInPassword(page: Page) {
  await page.goto("/warehouse/login");
  await page.getByLabel("Email").fill(KITCHEN.email);
  await page.getByLabel("Mật khẩu").fill(KITCHEN.password);
  await page.getByRole("button", { name: "Đăng nhập" }).click();
}

test("kitchen staff turn on two-step sign-in, sign in with a code and turn it off", async ({ page }) => {
  test.setTimeout(120_000);
  expect(KITCHEN.password.length, "SHOP_ADMIN_PASSWORD is set").toBeGreaterThanOrEqual(12);
  await signInPassword(page);
  await expect(page).toHaveURL(/\/warehouse$/);

  await page.goto("/warehouse/profile");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(page.getByText("Chưa bật", { exact: true })).toBeVisible();
  await expectNoViolations(page, "hồ sơ");

  await askedForPassword(page, "Bật xác thực hai bước");
  const setup = page.getByRole("dialog", { name: "Quét mã bằng ứng dụng xác thực" });
  await expect(setup.getByRole("img", { name: "Mã QR để thêm tài khoản vào ứng dụng xác thực" })).toBeVisible();
  const secret = (await setup.locator("code").textContent())?.trim() ?? "";
  expect(secret.replace(/\s/g, "")).toMatch(/^[A-Z2-7]{32}$/);
  await expectNoViolations(page, "quét mã");
  await typeCode(page, totp(secret));

  const codes = page.getByRole("dialog", { name: "Lưu mã khôi phục" });
  // Confirming hashes the eight recovery codes: ~4 s on the debug-built Rust Shop, more on a busy test machine.
  await expect(codes.getByRole("list", { name: "Các mã khôi phục" }).getByRole("listitem")).toHaveCount(8, {
    timeout: 15_000,
  });
  // The card behind the dialog reloads and its button changes colour: measure once that has happened.
  await expect(page.getByText("Đang bật", { exact: true })).toBeVisible();
  await expectNoViolations(page, "mã khôi phục");
  await codes.getByRole("button", { name: "Tôi đã lưu các mã" }).click();
  await expect(page.getByText("Đang bật", { exact: true })).toBeVisible();
  await expect(page.getByText("8 mã", { exact: true })).toBeVisible();

  await page.getByRole("button", { name: /^Tài khoản/ }).click();
  await page.getByRole("menuitem", { name: "Đăng xuất" }).click();
  await expect(page).toHaveURL(/\/warehouse\/login/);

  await nextStep(page);
  await signInPassword(page);
  await expect(page.getByRole("heading", { name: "Nhập mã xác thực" })).toBeVisible();
  await expectNoViolations(page, "bước nhập mã");
  await typeCode(page, totp(secret));
  await expect(page).toHaveURL(/\/warehouse$/);

  await page.goto("/warehouse/profile");
  await askedForPassword(page, "Tắt xác thực hai bước");
  await expect(page.getByText("Chưa bật", { exact: true })).toBeVisible();
});

test("the profile page fits a phone screen", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await signInPassword(page);
  await expect(page).toHaveURL(/\/warehouse$/);
  await page.goto("/warehouse/profile");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expectNoSideScroll(page, "hồ sơ 390");
  await expectNoViolations(page, "hồ sơ 390");
});
