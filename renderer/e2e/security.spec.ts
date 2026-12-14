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
    await page.route("**/admin/_rows/products*", csrfMismatch, { times: 1 });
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
test("after another tab signs in as someone else, a save in this tab writes nothing and the page reloads", async ({ context }) => {
  const tab1 = await context.newPage();
  await signIn(tab1, ADMIN);
  const key = await cakeKey(tab1);
  const before = await productName(context, key);
  await tab1.goto(`/admin/products/${key}/edit`);
  await tab1.getByRole("textbox", { name: "Tên" }).fill("Ghi bởi người cũ");

  const tab2 = await context.newPage();
  await tab2.goto("/admin");
  await signOut(tab2);
  await signIn(tab2, ADMIN_2);

  let writes = 0;
  tab1.on("request", (r) => {
    if (r.method() === "PATCH") writes += 1;
  });
  const reloaded = tab1.waitForEvent("load");
  await tab1.getByRole("button", { name: "Lưu" }).click();
  await reloaded;
  expect(writes, "no write is sent as the new user").toBe(0);
  expect(await productName(context, key)).toBe(before);
  await expect(tab1.getByRole("textbox", { name: "Tên" })).toHaveValue(before);
});

test("no page of the panel breaks the CSP or logs an error", async ({ page }) => {
  const problems: string[] = [];
  page.on("pageerror", (error) => problems.push(`page error: ${error.message}`));
  page.on("console", (message) => {
    // The browser logs every 401 answer (the login page asks _me before anyone signed in): expected.
    if (/status of 401/.test(message.text())) return;
    if (message.type() === "error" || message.type() === "warning") problems.push(`${message.type()}: ${message.text()}`);
  });
  await page.addInitScript(() => {
    document.addEventListener("securitypolicyviolation", (event) =>
      console.error(`CSP ${event.effectiveDirective} blocked ${event.blockedURI || "inline"}`),
    );
  });
  // Its own login: the sign-in page is checked too.
  await page.goto("/admin/login");
  await signIn(page, ADMIN);
  const key = await cakeKey(page);
  for (const path of ["/admin", "/admin/orders", "/admin/customers", "/admin/products", "/admin/products/create", `/admin/products/${key}/edit`, "/admin/categories"]) {
    await page.goto(path);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await page.waitForLoadState("networkidle");
  }
  expect(problems).toEqual([]);
});
