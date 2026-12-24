// Security behaviour against the real server: headers, the CSRF rule (a read is retried once, a write is never
// sent again on its own and keeps what was typed), and a session that changed hands in another tab.
import { expect, test, type BrowserContext, type Page, type Route } from "@playwright/test";
import { ADMIN, ADMIN_2, ADMIN_STATE, signIn, signOut } from "./fixtures/login";

const JSON_ACCEPT = { Accept: "application/json" };
const csrfMismatch = (route: Route) =>
  route.fulfill({
    status: 403,
    headers: { "Content-Type": "application/json", "X-CSRF-Error": "token-mismatch" },
    body: JSON.stringify({ message: "CSRF token mismatch." }),
  });
const pathOf = (url: string) => new URL(url).pathname;

/** Key of the seeded product "Bánh kem dâu 20 cm", through the panel API with the page's session. */
async function cakeKey(page: Page): Promise<string> {
  const res = await page.request.get("/admin/_rows/products?q=banh+kem+dau", { headers: JSON_ACCEPT });
  expect(res.status()).toBe(200);
  const row = ((await res.json()) as { data: { _key: string | number; name?: string }[] }).data[0];
  expect(row, "seeded product found").toBeTruthy();
  return String(row?._key);
}

async function productName(context: BrowserContext, key: string): Promise<string> {
  const res = await context.request.get(`/admin/_records/products/${key}`, { headers: JSON_ACCEPT });
  expect(res.status()).toBe(200);
  return ((await res.json()) as { data: { name: string } }).data.name;
}

test("the panel page and its JSON carry the security headers", async ({ page }) => {
  const shell = await page.request.get("/admin");
  expect(shell.status()).toBe(200);
  expect(shell.headers()["content-security-policy"]).toContain("frame-ancestors 'none'");
  expect(shell.headers()["x-frame-options"]).toBe("DENY");

  // The renderer embedded in tinoleaf-react, served by the app.
  const script = await page.request.get("/vendor/tinoleaf/tinoleaf.js");
  expect(script.status()).toBe(200);
  expect(script.headers()["content-type"]).toContain("javascript");
  const style = await page.request.get("/vendor/tinoleaf/tinoleaf.css");
  expect(style.status()).toBe(200);
  expect(style.headers()["content-type"]).toContain("text/css");

  const guest = await page.request.get("/admin/_me", { headers: JSON_ACCEPT });
  expect(guest.status()).toBe(401);
  expect(guest.headers()["cache-control"]).toContain("no-store");
});

test.describe("signed in", () => {
  test.use({ storageState: ADMIN_STATE });

  test("the JSON of a signed-in user is not cached either", async ({ page }) => {
    const me = await page.request.get("/admin/_me", { headers: JSON_ACCEPT });
    expect(me.status()).toBe(200);
    expect(me.headers()["cache-control"]).toContain("no-store");
  });

  test("a read refused for CSRF is retried once after renewing the session", async ({ page }) => {
    const asked: string[] = [];
    page.on("request", (r) => {
      const path = pathOf(r.url());
      if (path === "/admin/_me" || path === "/admin/_rows/products") asked.push(path);
    });
    // Not `{ times: 1 }`: Playwright then stops intercepting while the page already sends the next request, and may never
    // report that one.
    let refused = false;
    await page.route("**/admin/_rows/products*", (route) => {
      if (refused) return route.continue();
      refused = true;
      return csrfMismatch(route);
    });
    await page.goto("/admin/products");
    await expect(page.getByRole("cell", { name: /Bánh kem dâu 20 cm/ }).first()).toBeVisible();
    const rows = asked.filter((p) => p === "/admin/_rows/products");
    expect(rows).toHaveLength(2);
    expect(asked.slice(asked.indexOf("/admin/_rows/products"))).toContain("/admin/_me");
  });

  test("a save refused for CSRF is not sent again, keeps the typed text and saves on the next press", async ({ page, context }) => {
    const key = await cakeKey(page);
    await page.goto(`/admin/products/${key}/edit`);
    const name = page.getByRole("textbox", { name: "Tên" });
    await expect(name).toHaveValue(/Bánh kem dâu/);

    // A real mismatch from the server: the first write goes out with a stale X-XSRF-TOKEN and without
    // Sec-Fetch-Site (with it, the framework lets a same-origin request through without the token). The browser
    // adds that header back on its own, so writes go out through route.fetch, with the page's cookies. The renderer
    // checks _me before each write, which renews the cookie: the second write carries the real token.
    let writes = 0;
    await page.route("**/admin/_records/products/**", async (route) => {
      if (route.request().method() === "GET") return route.continue();
      writes += 1;
      const headers = { ...route.request().headers() };
      delete headers["sec-fetch-site"];
      if (writes === 1) headers["x-xsrf-token"] = "hong";
      await route.fulfill({ response: await route.fetch({ headers }) });
    });

    const typed = "Bánh kem dâu 20 cm (thử phiên)";
    await name.fill(typed);
    const refused = page.waitForResponse((r) => r.request().method() === "PATCH");
    await page.getByRole("button", { name: "Lưu" }).click();
    const first = await refused;
    expect(first.status()).toBe(403);
    expect(first.headers()["x-csrf-error"]).toBe("token-mismatch");
    await expect(page.getByText("Phiên đăng nhập vừa được làm mới, bấm lại để gửi.")).toBeVisible();
    await expect(name).toHaveValue(typed);
    await page.waitForTimeout(500);
    expect(writes, "the save was sent once").toBe(1);

    const saved = page.waitForResponse((r) => r.request().method() === "PATCH");
    await page.getByRole("button", { name: "Lưu" }).click();
    expect((await saved).status()).toBe(200);
    expect(writes).toBe(2);
    expect(await productName(context, key)).toBe(typed);
  });

});

// Its own logins: tab 2 signs out, which would end the shared session of signed-in.setup.ts.
// Tests both dirty-form Save lock (preserves typed text, 0 PATCH, no reload) and clean-form reload (0.3.2 behavior)
// under a single account switch so `/admin/_login` stays well within its 20-per-15m IP rate limit.
test("after another tab signs in as someone else, a dirty form locks Save without writing while a clean form reloads the page", async ({
  context,
}) => {
  const tabDirty = await context.newPage();
  await signIn(tabDirty, ADMIN);
  const key = await cakeKey(tabDirty);
  const before = await productName(context, key);

  await tabDirty.goto(`/admin/products/${key}/edit`);
  await tabDirty.getByRole("textbox", { name: "Tên" }).fill("Ghi bởi người cũ");

  const tabClean = await context.newPage();
  await tabClean.goto(`/admin/products/${key}/edit`);
  await expect(tabClean.getByRole("textbox", { name: "Tên" })).toHaveValue(before);

  const tab2 = await context.newPage();
  await tab2.goto("/admin");
  await signOut(tab2);
  await signIn(tab2, ADMIN_2);

  // 1. Dirty form: locks Save, does NOT reload, keeps typed text, shows lock alert, and refuses second submit too.
  let dirtyWrites = 0;
  let dirtyReloads = 0;
  tabDirty.on("request", (r) => {
    if (r.method() === "PATCH") dirtyWrites += 1;
  });
  tabDirty.on("load", () => {
    dirtyReloads += 1;
  });

  await tabDirty.getByRole("button", { name: "Lưu" }).first().click();
  const lockAlert = tabDirty
    .getByRole("alert")
    .filter({ hasText: "Phiên đăng nhập đã chuyển sang tài khoản khác" });
  await expect(lockAlert).toBeVisible();
  await expect(lockAlert.getByRole("button", { name: "Tải lại trang" })).toBeVisible();
  await expect(tabDirty.getByRole("textbox", { name: "Tên" })).toHaveValue("Ghi bởi người cũ");
  await expect(tabDirty.getByRole("button", { name: "Lưu" }).first()).toBeDisabled();

  await tabDirty.locator("form").evaluate((f: HTMLFormElement) => f.requestSubmit());
  await tabDirty.waitForTimeout(300);

  expect(dirtyReloads, "dirty form is held without reloading").toBe(0);
  expect(dirtyWrites, "no write is sent as the new user from dirty form").toBe(0);
  expect(await productName(context, key)).toBe(before);

  // 2. Clean form (no unsaved edits): sends 0 PATCH requests and automatically reloads the page as in 0.3.2.
  let cleanWrites = 0;
  tabClean.on("request", (r) => {
    if (r.method() === "PATCH") cleanWrites += 1;
  });
  const reloaded = tabClean.waitForEvent("load");
  await tabClean.getByRole("button", { name: "Lưu" }).click();
  await reloaded;
  expect(cleanWrites, "no write is sent as the new user from clean form").toBe(0);
  expect(await productName(context, key)).toBe(before);
  await expect(tabClean.getByRole("textbox", { name: "Tên" })).toHaveValue(before);
});

test("no page of the panel breaks the CSP or logs an error", async ({ browser }, testInfo) => {
  const problems: string[] = [];
  const attachGuards = async (p: Page) => {
    p.on("pageerror", (error) => problems.push(`page error: ${error.message}`));
    p.on("console", (message) => {
      // The browser logs every 401 answer (the login page asks _me before anyone signed in): expected.
      if (/status of 401/.test(message.text())) return;
      if (message.type() === "error" || message.type() === "warning") {
        problems.push(`${message.type()}: ${message.text()}`);
      }
    });
    await p.addInitScript(() => {
      document.addEventListener("securitypolicyviolation", (event) =>
        console.error(`CSP ${event.effectiveDirective} blocked ${event.blockedURI || "inline"}`),
      );
    });
  };

  const { baseURL, locale, timezoneId, viewport } = testInfo.project.use;
  const guestCtx = await browser.newContext({ baseURL, locale, timezoneId, viewport });
  const signedCtx = await browser.newContext({ baseURL, locale, timezoneId, viewport, storageState: ADMIN_STATE });
  try {
    const guestPage = await guestCtx.newPage();
    await attachGuards(guestPage);
    await guestPage.goto("/admin/login");
    await expect(guestPage.getByRole("heading", { level: 1 })).toBeVisible();
    await guestPage.waitForLoadState("networkidle");

    const page = await signedCtx.newPage();
    await attachGuards(page);
    const key = await cakeKey(page);
    for (const path of [
      "/admin",
      "/admin/orders",
      "/admin/customers",
      "/admin/products",
      "/admin/products/create",
      `/admin/products/${key}/edit`,
      "/admin/categories",
    ]) {
      await page.goto(path);
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      await page.waitForLoadState("networkidle");
    }
    expect(problems).toEqual([]);
  } finally {
    await guestCtx.close();
    await signedCtx.close();
  }
});
