// Sign-in against the real server: one generic error for every refusal (wrong password, unknown email, a user
// who may not open the panel), no remember cookie for a refused user, and the throttle after repeated failures.
import { expect, test, type Page } from "@playwright/test";
import { ADMIN, USER, signIn, submitLogin } from "./fixtures/login";

const alert = (page: Page) => page.getByRole("alert");

async function alertText(page: Page) {
  await expect(alert(page)).toBeVisible();
  return (await alert(page).textContent())?.trim() ?? "";
}

test("wrong password and unknown email get the same error; the right password signs in", async ({ page }) => {
  expect((await submitLogin(page, { email: ADMIN.email, password: "mat-khau-sai-0001" })).status()).toBe(422);
  const wrongPassword = await alertText(page);
  expect(wrongPassword).not.toBe("");

  expect((await submitLogin(page, { email: "khong-co-ai@example.com", password: "mat-khau-sai-0001" })).status()).toBe(422);
  await expect(alert(page)).toHaveText(wrongPassword);

  await signIn(page, ADMIN);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
});

test("a user who may not open the panel gets the same error, no session and no remember cookie", async ({ page, context }) => {
  expect((await submitLogin(page, { email: ADMIN.email, password: "mat-khau-sai-0002" })).status()).toBe(422);
  const generic = await alertText(page);

  expect((await submitLogin(page, USER, { remember: true })).status()).toBe(422);
  await expect(alert(page)).toHaveText(generic);
  await expect(page).toHaveURL(/\/admin\/login/);

  const me = await page.request.get("/admin/_me", { headers: { Accept: "application/json" } });
  expect(me.status()).toBe(401);
  const cookies = await context.cookies();
  expect(cookies.map((c) => c.name).filter((name) => /remember/i.test(name))).toEqual([]);
});

test("the sixth failed attempt for one account is throttled and the page says how long to wait", async ({ page }) => {
  // An address of its own, so no other spec (or administrator) is locked out.
  const account = { email: "thu-khoa@example.com", password: "mat-khau-sai-0003" };
  for (let attempt = 1; attempt <= 5; attempt++) {
    expect((await submitLogin(page, account)).status(), `attempt ${attempt}`).toBe(422);
  }
  expect((await submitLogin(page, account)).status()).toBe(429);
  await expect(alert(page)).toContainText(/Thử lại sau \d+ (phút|giây)\./);
});
