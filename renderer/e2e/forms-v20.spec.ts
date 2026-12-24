// Phase 11 (schema/v1 1.20) end-to-end suite across Rust, Go, and PHP Shops:
// 1. Zero-false-positive sweep: visit every create, edit, and custom-page form in /admin and /warehouse, touch nothing,
//    navigate away via sidebar link -> leave dialog must NEVER appear.
// 2. Browser Back and Forward navigation when no form is mounted.
// 3. /admin/products/create UI upgrades: automatic FileUpload constraints summary, live Vietnamese Unicode character
//    counter, ChoiceButtons click & Arrow-key selection in option_groups, floating SaveBar visibility & 390px safety.
// 4. "Lưu và tạo tiếp": rapid synchronous double-click creates only 1 record, retains keep_on_create_another category_id,
//    clears name & sku, shows accessible polite toast with link to open created record, focuses first input, dirty=false.
// 5. Unsaved leave dialog: SPA link -> Stay; Browser Back -> Stay; Browser Back -> Discard navigates back.
// 6. Full 401 session expiry -> re-login in 2nd tab -> focus 1st tab -> CSRF refreshed -> Save once (200), plus
//    different-user login in 2nd tab locks Save with account-changed reload banner.
import { expect, test, type BrowserContext, type Locator, type Page } from "@playwright/test";
import { ADMIN, ADMIN_STATE, KITCHEN, type Account } from "./fixtures/login";

const JSON_ACCEPT = { Accept: "application/json" };

async function firstUpdatableRowKey(page: Page, basePath: string, slug: string): Promise<string | null> {
  const res = await page.request.get(`${basePath}/_rows/${slug}?per_page=10`, { headers: JSON_ACCEPT });
  if (res.status() !== 200) return null;
  const body = (await res.json()) as {
    data?: Array<{ _key: string | number; _can?: { update?: boolean } }>;
  };
  const row = body.data?.find((r) => r._can?.update !== false) ?? body.data?.[0];
  return row ? String(row._key) : null;
}

async function canOpenFormPage(page: Page, basePath: string, pageId: string): Promise<boolean> {
  const res = await page.request.get(`${basePath}/_schema?page=${encodeURIComponent(pageId)}`, {
    headers: JSON_ACCEPT,
  });
  if (res.status() !== 200) return false;
  const body = (await res.json()) as {
    page?: { kind?: string; can?: { create?: boolean; update?: boolean } };
    form?: unknown;
    blocks?: Array<{ type?: string }>;
  };
  if (body.page?.kind === "create") return Boolean(body.form && body.page.can?.create !== false);
  if (body.page?.kind === "edit") return Boolean(body.form && body.page.can?.update !== false);
  if (body.page?.kind === "custom") return Boolean(body.blocks?.some((b) => b.type === "form"));
  return false;
}

test.describe.serial("v1.20 form upgrades across Shop panels", () => {
  let context: BrowserContext;

  test.beforeAll(async ({ browser }, testInfo) => {
    const { baseURL, locale, timezoneId, viewport } = testInfo.project.use;
    context = await browser.newContext({ baseURL, locale, timezoneId, viewport, storageState: ADMIN_STATE });
  });

  test.afterAll(async () => {
    await context.close();
  });

  test("zero false-positive sweep: opening every create, edit, and custom form without edits never prompts on leave", async () => {
    const page = await context.newPage();
    try {
      const adminSlugs = ["orders", "customers", "products", "categories", "tags", "staff"];
      const adminFormUrls: Array<{ url: string; leaveLink: RegExp; leaveTarget: RegExp }> = [];

      for (const slug of adminSlugs) {
        if (await canOpenFormPage(page, "/admin", `${slug}/create`)) {
          adminFormUrls.push({
            url: `/admin/${slug}/create`,
            leaveLink: slug === "orders" ? /Khách hàng/ : /Đơn hàng/,
            leaveTarget: slug === "orders" ? /\/admin\/customers$/ : /\/admin\/orders$/,
          });
        }
        const key = await firstUpdatableRowKey(page, "/admin", slug);
        if (key !== null && (await canOpenFormPage(page, "/admin", `${slug}/${key}/edit`))) {
          adminFormUrls.push({
            url: `/admin/${slug}/${encodeURIComponent(key)}/edit`,
            leaveLink: slug === "orders" ? /Khách hàng/ : /Đơn hàng/,
            leaveTarget: slug === "orders" ? /\/admin\/customers$/ : /\/admin\/orders$/,
          });
        }
      }

      if (await canOpenFormPage(page, "/admin", "shift-ops")) {
        adminFormUrls.push({
          url: "/admin/shift-ops",
          leaveLink: /Đơn hàng/,
          leaveTarget: /\/admin\/orders$/,
        });
      }

      expect(adminFormUrls.length).toBeGreaterThanOrEqual(9);

      for (const entry of adminFormUrls) {
        await page.goto(entry.url);
        await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
        await page.waitForLoadState("networkidle");

        // On product edit, also visit the second tab (Repeater + ChoiceButtons + Tags + CheckboxList) untouched.
        if (entry.url.includes("/admin/products/") && entry.url.endsWith("/edit")) {
          const secondTab = page.getByRole("tab", { name: /Mô tả & Tuỳ chọn/ });
          if (await secondTab.isVisible()) {
            await secondTab.click();
            await page.waitForLoadState("networkidle");
          }
        }

        const nav = page.getByRole("navigation").first();
        await nav.getByRole("link", { name: entry.leaveLink }).first().click();
        await expect(page.getByRole("dialog", { name: "Rời trang khi chưa lưu?" })).toHaveCount(0);
        await expect(page).toHaveURL(entry.leaveTarget);
      }

      // Sweep /warehouse panel edit form as well.
      const stockKey = await firstUpdatableRowKey(page, "/warehouse", "stock");
      expect(stockKey).not.toBeNull();
      await page.goto(`/warehouse/stock/${encodeURIComponent(stockKey!)}/edit`);
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      await expect(page.getByRole("textbox", { name: "Tồn kho" })).toBeVisible();
      await page.waitForLoadState("networkidle");

      await page.getByRole("navigation").first().getByRole("link", { name: /Đơn cần chuẩn bị/ }).click();
      await expect(page.getByRole("dialog", { name: "Rời trang khi chưa lưu?" })).toHaveCount(0);
      await expect(page).toHaveURL(/\/warehouse\/orders$/);
    } finally {
      await page.close();
    }
  });

  test("browser Back and Forward navigate cleanly across non-form pages", async () => {
    const page = await context.newPage();
    try {
      await page.goto("/admin");
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();

      const nav = page.getByRole("navigation").first();
      await nav.getByRole("link", { name: /Đơn hàng/ }).first().click();
      await expect(page).toHaveURL(/\/admin\/orders$/);

      await nav.getByRole("link", { name: /Khách hàng/ }).first().click();
      await expect(page).toHaveURL(/\/admin\/customers$/);

      await nav.getByRole("link", { name: /Sản phẩm/ }).first().click();
      await expect(page).toHaveURL(/\/admin\/products$/);

      await page.goBack();
      await expect(page).toHaveURL(/\/admin\/customers$/);

      await page.goBack();
      await expect(page).toHaveURL(/\/admin\/orders$/);

      await page.goForward();
      await expect(page).toHaveURL(/\/admin\/customers$/);

      await page.goForward();
      await expect(page).toHaveURL(/\/admin\/products$/);
    } finally {
      await page.close();
    }
  });

  test("product create renders constraints summary, Unicode counter, ChoiceButtons, floating SaveBar, and 390px non-overlap", async () => {
    const assertFloatingBarPinned = async (floatingBar: Locator, viewportHeight: number) => {
      await expect(floatingBar).toBeInViewport({ ratio: 1 });
      const box = await floatingBar.boundingBox();
      expect(box).not.toBeNull();
      const bottomGap = viewportHeight - (box!.y + box!.height);
      expect(bottomGap).toBeGreaterThanOrEqual(8);
      expect(bottomGap).toBeLessThanOrEqual(40);
    };

    const scrollAppTo = async (ratio: number) => {
      await page.evaluate((r) => {
        const scroller = document.getElementById("noi-dung")?.parentElement ?? document.scrollingElement;
        if (!scroller) return;
        const maxScroll = Math.max(0, scroller.scrollHeight - scroller.clientHeight);
        scroller.scrollTo(0, Math.floor(maxScroll * r));
      }, ratio);
    };

    const page = await context.newPage();
    try {
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.goto("/admin/products/create");

      const nameInput = page.getByRole("textbox", { name: "Tên" });
      await expect(nameInput).toBeVisible();

      // 1. Automatic FileUpload constraints hint (single image, max_kb = 1024).
      await expect(page.getByText("Định dạng: JPG, PNG, WebP, GIF · Tối đa 1 MB")).toBeVisible();

      // 2. Live Unicode character counter with Vietnamese diacritics.
      await expect(page.getByText("0 / 120")).toBeVisible();
      await nameInput.fill("Bánh cốm Hà Nội");
      await expect(page.getByText("15 / 120")).toBeVisible();

      // 3. ChoiceButtons in Tab 2 Repeater ("Nhóm lựa chọn" -> "Kiểu hiển thị"): click & ArrowRight selection,
      //    plus 3 option groups so the form spans multiple screens at both 1440x900 and 390x640.
      await page.getByRole("tab", { name: /Mô tả & Tuỳ chọn/ }).click();
      const addGroupBtn = page.getByRole("button", { name: "Thêm nhóm lựa chọn" });
      await addGroupBtn.click();
      await addGroupBtn.click();
      await addGroupBtn.click();

      const displayGroup = page.getByRole("radiogroup", { name: "Kiểu hiển thị" }).first();
      await expect(displayGroup).toBeVisible();
      const dropdownRadio = displayGroup.getByRole("radio", { name: "Danh sách thả" });
      const swatchRadio = displayGroup.getByRole("radio", { name: "Ô màu" });

      await dropdownRadio.click();
      await expect(dropdownRadio).toHaveAttribute("aria-checked", "true");
      await expect(page.getByRole("textbox", { name: "Ghi chú ô màu" })).toHaveCount(0);

      await dropdownRadio.focus();
      await page.keyboard.press("ArrowRight");
      await expect(swatchRadio).toHaveAttribute("aria-checked", "true");
      await expect(page.getByRole("textbox", { name: "Ghi chú ô màu" })).toBeVisible();

      // 4. Floating SaveBar at 1440x900: pinned in viewport at top of page and middle of page (8..40px from bottom),
      //    and hides when footer SaveBar scrolls into view.
      const floatingBar = page.locator('[data-save-bar="floating"]');
      await scrollAppTo(0);
      await assertFloatingBarPinned(floatingBar, 900);

      await scrollAppTo(0.45);
      await assertFloatingBarPinned(floatingBar, 900);

      await page.locator('[data-save-bar="footer"]').scrollIntoViewIfNeeded();
      await expect(floatingBar).toHaveCount(0);

      // 5. At 390x640 mobile viewport: no horizontal overflow, floating SaveBar pinned at top and middle of page,
      //    focusing an input positioned behind the floating SaveBar scrolls it clear while floating SaveBar stays in viewport,
      //    and hides when footer SaveBar enters view.
      await page.setViewportSize({ width: 390, height: 640 });
      await scrollAppTo(0);
      const noHorizontalOverflow = await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth,
      );
      expect(noHorizontalOverflow).toBe(true);
      await assertFloatingBarPinned(floatingBar, 640);

      await scrollAppTo(0.45);
      await assertFloatingBarPinned(floatingBar, 640);

      const groupNameInput = page.getByRole("textbox", { name: "Tên nhóm" }).first();
      await page.evaluate(() => {
        if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
      });
      // Position the first group's "Tên nhóm" input directly underneath the floating SaveBar before focusing it.
      const placedBehindBar = await groupNameInput.evaluate((target) => {
        const scroller = document.getElementById("noi-dung")?.parentElement;
        const bar = document.querySelector<HTMLElement>('[data-save-bar="floating"]');
        if (!scroller || !bar) return false;
        const barRect = bar.getBoundingClientRect();
        const targetRect = target.getBoundingClientRect();
        scroller.scrollTop += targetRect.bottom - (barRect.top + 24);
        const afterTarget = target.getBoundingClientRect();
        const afterBar = bar.getBoundingClientRect();
        return afterTarget.bottom > afterBar.top + 8;
      });
      expect(placedBehindBar).toBe(true);
      await assertFloatingBarPinned(floatingBar, 640);

      await groupNameInput.focus();
      await assertFloatingBarPinned(floatingBar, 640);
      const notCovered = await page.evaluate(() => {
        const active = document.activeElement as HTMLElement | null;
        const bar = document.querySelector<HTMLElement>('[data-save-bar="floating"]');
        if (!active || !bar) return false;
        return active.getBoundingClientRect().bottom <= bar.getBoundingClientRect().top + 2;
      });
      expect(notCovered).toBe(true);

      await page.locator('[data-save-bar="footer"]').scrollIntoViewIfNeeded();
      await expect(floatingBar).toHaveCount(0);
    } finally {
      await page.close();
    }
  });

  test("Save and create another: rapid double-click creates 1 record, keeps category_id, announces link toast, focuses first input, and sets dirty=false", async () => {
    const page = await context.newPage();
    try {
      const optionsReady = page.waitForResponse(
        (res) => new URL(res.url()).pathname === "/admin/_options/products/category_id",
      );
      await page.goto("/admin/products/create");
      expect((await optionsReady).status()).toBe(200);

      const nameInput = page.getByRole("textbox", { name: "Tên" });
      const skuInput = page.getByRole("textbox", { name: "SKU" });
      const category = page.getByRole("combobox", { name: "Danh mục" });
      const price = page.getByRole("textbox", { name: "Giá bán, đơn vị đồng" });

      await category.click();
      await category.fill("banh");
      await page.getByRole("option", { name: "Bánh kem" }).click();
      await expect(category).toHaveValue("Bánh kem");

      const uniqueSku = `P11-CA-${Date.now()}`;
      await nameInput.fill("Bánh tạo tiếp một lần");
      await skuInput.fill(uniqueSku);
      await price.pressSequentially("310000");

      let postCount = 0;
      page.on("request", (req) => {
        if (req.method() === "POST" && new URL(req.url()).pathname === "/admin/_records/products") {
          postCount += 1;
        }
      });

      const createResPromise = page.waitForResponse(
        (res) => res.request().method() === "POST" && new URL(res.url()).pathname === "/admin/_records/products",
      );
      const saveAnotherBtn = page.getByRole("button", { name: "Lưu và tạo tiếp" });
      await expect(saveAnotherBtn).toBeVisible();

      // Rapid synchronous double-click in browser DOM: must send exactly 1 POST!
      await saveAnotherBtn.evaluate((btn: HTMLButtonElement) => {
        btn.click();
        btn.click();
      });

      const createRes = await createResPromise;
      expect(createRes.status()).toBe(201);
      const createdBody = (await createRes.json()) as { key: string };
      expect(postCount).toBe(1);

      await expect(page).toHaveURL(/\/admin\/products\/create$/);
      await expect(nameInput).toHaveValue("");
      await expect(skuInput).toHaveValue("");
      await expect(category).toHaveValue("Bánh kem");
      await expect(nameInput).toBeFocused();

      // Screen-reader accessible status toast with link to open the newly created record.
      const openRecordLink = page.getByRole("link", { name: "Mở bản ghi vừa tạo" });
      await expect(openRecordLink).toBeVisible();
      await expect(openRecordLink).toHaveAttribute("href", `/admin/products/${createdBody.key}/edit`);

      // Verify exactly 1 row exists on the server for uniqueSku.
      const checkRows = await page.request.get(`/admin/_rows/products?q=${encodeURIComponent(uniqueSku)}`, {
        headers: JSON_ACCEPT,
      });
      expect(checkRows.status()).toBe(200);
      expect(((await checkRows.json()) as { total: number }).total).toBe(1);

      // `dirty === false` immediately after Save and create another -> clicking Orders leaves without warning!
      await page.getByRole("navigation").first().getByRole("link", { name: /Đơn hàng/ }).first().click();
      await expect(page.getByRole("dialog", { name: "Rời trang khi chưa lưu?" })).toHaveCount(0);
      await expect(page).toHaveURL(/\/admin\/orders$/);
    } finally {
      await page.close();
    }
  });

  test("unsaved leave dialog protects SPA links and Browser Back, preserves input on Stay, and leaves on Discard", async () => {
    const page = await context.newPage();
    try {
      await page.goto("/admin/orders");
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();

      await page.getByRole("navigation").first().getByRole("link", { name: /Sản phẩm/ }).first().click();
      await expect(page).toHaveURL(/\/admin\/products$/);
      await page.getByRole("button", { name: "Tạo sản phẩm" }).click();
      await expect(page).toHaveURL(/\/admin\/products\/create$/);

      const nameInput = page.getByRole("textbox", { name: "Tên" });
      await nameInput.fill("Bánh đang sửa dở");

      // 1. Click sidebar Orders link -> dialog opens -> Stay keeps URL & input.
      await page.getByRole("navigation").first().getByRole("link", { name: /Đơn hàng/ }).first().click();
      const spaDialog = page.getByRole("dialog", { name: "Rời trang khi chưa lưu?" });
      await expect(spaDialog).toBeVisible();
      await spaDialog.getByRole("button", { name: "Ở lại tiếp tục sửa" }).click();
      await expect(spaDialog).toHaveCount(0);
      await expect(page).toHaveURL(/\/admin\/products\/create$/);
      await expect(nameInput).toHaveValue("Bánh đang sửa dở");

      // 2. Browser Back -> dialog opens -> Stay keeps URL & input.
      await page.goBack();
      const backStayDialog = page.getByRole("dialog", { name: "Rời trang khi chưa lưu?" });
      await expect(backStayDialog).toBeVisible();
      await backStayDialog.getByRole("button", { name: "Ở lại tiếp tục sửa" }).click();
      await expect(backStayDialog).toHaveCount(0);
      await expect(page).toHaveURL(/\/admin\/products\/create$/);
      await expect(nameInput).toHaveValue("Bánh đang sửa dở");

      // 3. Browser Back -> Discard navigates back to /admin/products.
      await page.goBack();
      const backDiscardDialog = page.getByRole("dialog", { name: "Rời trang khi chưa lưu?" });
      await expect(backDiscardDialog).toBeVisible();
      await backDiscardDialog.getByRole("button", { name: "Bỏ thay đổi và rời trang" }).click();
      await expect(page).toHaveURL(/\/admin\/products$/);
    } finally {
      await page.close();
    }
  });

  test("ContextPicker asks before PUT when form is dirty, reloads form & _options on confirmed store switch, and re-arms leave guard", async () => {
    const page = await context.newPage();
    try {
      await page.goto("/admin/products/create");
      const nameInput = page.getByRole("textbox", { name: "Tên" });
      await expect(nameInput).toBeVisible();

      const storePicker = page.getByRole("button", { name: /^Cửa hàng làm việc:/ });
      await expect(storePicker).toContainText("Tất cả cửa hàng");

      await nameInput.fill("Bánh nháp cửa hàng cũ");

      let putStoreCalls = 0;
      let optionsFetches = 0;
      page.on("request", (req) => {
        const pathname = new URL(req.url()).pathname;
        if (req.method() === "PUT" && pathname === "/shop/working-store") putStoreCalls += 1;
        if (pathname === "/admin/_options/products/category_id") optionsFetches += 1;
      });

      // 1. ContextPicker while dirty: asks BEFORE calling PUT /shop/working-store; choosing Stay keeps original store.
      await storePicker.click();
      await page
        .getByRole("listbox", { name: "Cửa hàng làm việc" })
        .getByRole("option", { name: /Cửa hàng Quận 1/ })
        .click();
      const storeStayDialog = page.getByRole("dialog", { name: "Rời trang khi chưa lưu?" });
      await expect(storeStayDialog).toBeVisible();
      expect(putStoreCalls).toBe(0);

      await storeStayDialog.getByRole("button", { name: "Ở lại tiếp tục sửa" }).click();
      await expect(storeStayDialog).toHaveCount(0);
      expect(putStoreCalls).toBe(0);
      await expect(storePicker).toContainText("Tất cả cửa hàng");
      await expect(nameInput).toHaveValue("Bánh nháp cửa hàng cũ");

      // 2. Confirming ContextPicker switch sends PUT /shop/working-store, discards old draft, refreshes _options,
      //    and re-arms leave guard for subsequent typing in the new store.
      const optionsBefore = optionsFetches;
      await storePicker.click();
      await page
        .getByRole("listbox", { name: "Cửa hàng làm việc" })
        .getByRole("option", { name: /Cửa hàng Quận 1/ })
        .click();
      const storeDiscardDialog = page.getByRole("dialog", { name: "Rời trang khi chưa lưu?" });
      await expect(storeDiscardDialog).toBeVisible();
      const putStoreDone = page.waitForResponse(
        (res) => res.request().method() === "PUT" && new URL(res.url()).pathname === "/shop/working-store",
      );
      const refreshedOptions = page.waitForResponse(
        (res) => new URL(res.url()).pathname === "/admin/_options/products/category_id",
      );
      await storeDiscardDialog.getByRole("button", { name: "Bỏ thay đổi và rời trang" }).click();
      expect((await putStoreDone).status()).toBe(204);
      expect((await refreshedOptions).status()).toBe(200);
      expect(putStoreCalls).toBe(1);
      expect(optionsFetches).toBeGreaterThan(optionsBefore);
      await expect(storePicker).toContainText("Cửa hàng Quận 1");
      await expect(page.getByRole("textbox", { name: "Tên" })).toHaveValue("");

      // 3. Subsequent edit in new store re-arms the leave guard; clear back to clean and restore "Tất cả cửa hàng".
      await page.getByRole("textbox", { name: "Tên" }).fill("Nháp mới sau đổi cửa hàng");
      await page.getByRole("navigation").first().getByRole("link", { name: /Đơn hàng/ }).first().click();
      const rearmedDialog = page.getByRole("dialog", { name: "Rời trang khi chưa lưu?" });
      await expect(rearmedDialog).toBeVisible();
      await rearmedDialog.getByRole("button", { name: "Ở lại tiếp tục sửa" }).click();

      await page.getByRole("textbox", { name: "Tên" }).fill("");
      await storePicker.click();
      const resetStoreDone = page.waitForResponse(
        (res) => res.request().method() === "PUT" && new URL(res.url()).pathname === "/shop/working-store",
      );
      await page
        .getByRole("listbox", { name: "Cửa hàng làm việc" })
        .getByRole("option", { name: "Tất cả cửa hàng" })
        .click();
      expect((await resetStoreDone).status()).toBe(204);
      await expect(page.getByRole("dialog", { name: "Rời trang khi chưa lưu?" })).toHaveCount(0);
      await expect(storePicker).toContainText("Tất cả cửa hàng");
    } finally {
      await page.request
        .put("/shop/working-store", { headers: JSON_ACCEPT, data: { store: "all" } })
        .catch(() => undefined);
      await page.close();
    }
  });
});

async function signInWarehouse(page: Page, account: Account) {
  await page.goto("/warehouse/login");
  await page.getByLabel("Email").fill(account.email);
  await page.getByLabel("Mật khẩu").fill(account.password);
  const res = page.waitForResponse((r) => new URL(r.url()).pathname === "/warehouse/_login");
  await page.getByRole("button", { name: "Đăng nhập" }).click();
  expect((await res).status()).toBe(204);
  await expect(page).not.toHaveURL(/\/warehouse\/login/);
  await expect(page.getByRole("button", { name: /^Tài khoản/ })).toBeVisible();
}

async function signOutWarehouse(page: Page) {
  await page.getByRole("button", { name: /^Tài khoản/ }).click();
  await page.getByRole("menuitem", { name: "Đăng xuất" }).click();
  await expect(page).toHaveURL(/\/warehouse\/login/);
}

// Runs on the Bếp & Kho panel at `/warehouse`, whose 20-per-15m IP sign-in counter is separate from `/admin`
// (as in profile.spec.ts) and which never mutates product names in `/admin`.
test("401 session expiry -> re-login in 2nd tab refreshes CSRF and saves once; different user locks Save; sign-out asks before POST _logout", async ({
  browser,
}, testInfo) => {
  const { baseURL, locale, timezoneId, viewport } = testInfo.project.use;
  // Five sign-ins: without a graphics card the 3D scene of the sign-in page takes about ten seconds each time, on a busy
  // machine more. With reduced motion the page draws its still picture.
  const isolated = await browser.newContext({ baseURL, locale, timezoneId, viewport, reducedMotion: "reduce" });
  try {
    const tab1 = await isolated.newPage();
    await signInWarehouse(tab1, KITCHEN);

    const rowsRes = await tab1.request.get("/warehouse/_rows/stock?per_page=10", { headers: JSON_ACCEPT });
    expect(rowsRes.status()).toBe(200);
    const rows = ((await rowsRes.json()) as { data: Array<{ _key: string | number; sku?: string }> }).data;
    const picked = rows.find((r) => r.sku !== "BK-0142") ?? rows[0]!;
    const stockKey = String(picked._key);

    await tab1.goto(`/warehouse/stock/${encodeURIComponent(stockKey)}/edit`);
    const stockInput = tab1.getByRole("textbox", { name: "Tồn kho" });
    await expect(stockInput).toBeVisible();
    const originalStock = await stockInput.inputValue();
    const nextStock = String((Number.parseInt(originalStock, 10) || 10) + 1);

    // 1. Sign-out while dirty asks BEFORE calling POST /warehouse/_logout; Stay keeps session alive.
    let logoutCalls = 0;
    tab1.on("request", (req) => {
      if (req.method() === "POST" && new URL(req.url()).pathname === "/warehouse/_logout") {
        logoutCalls += 1;
      }
    });
    await stockInput.fill(nextStock);
    await tab1.getByRole("button", { name: /^Tài khoản/ }).click();
    await tab1.getByRole("menuitem", { name: "Đăng xuất" }).click();
    const logoutStayDialog = tab1.getByRole("dialog", { name: "Rời trang khi chưa lưu?" });
    await expect(logoutStayDialog).toBeVisible();
    expect(logoutCalls).toBe(0);
    await logoutStayDialog.getByRole("button", { name: "Ở lại tiếp tục sửa" }).click();
    await expect(logoutStayDialog).toHaveCount(0);
    expect(logoutCalls).toBe(0);

    // 2. Open Tab 2 and sign out on the server, invalidating Tab 1's session & CSRF token.
    const tab2 = await isolated.newPage();
    await tab2.goto("/warehouse");
    await signOutWarehouse(tab2);

    // Tab 1 tries to Save -> receives 401 -> stays on form with warning banner and new-tab `/warehouse/login` link.
    await tab1.bringToFront();
    await tab1.getByRole("button", { name: "Lưu" }).click();
    const expiredAlert = tab1.getByRole("alert").filter({ hasText: "Phiên đăng nhập đã hết" });
    await expect(expiredAlert).toBeVisible();
    const loginLink = expiredAlert.getByRole("link", { name: "Mở trang đăng nhập ở tab mới" });
    await expect(loginLink).toHaveAttribute("target", "_blank");
    await expect(loginLink).toHaveAttribute("href", "/warehouse/login");
    await expect(stockInput).toHaveValue(nextStock);

    // Re-login as the SAME user (KITCHEN) in Tab 2 -> return & focus Tab 1 -> banner disappears -> Save succeeds once!
    await tab2.bringToFront();
    await signInWarehouse(tab2, KITCHEN);

    await tab1.bringToFront();
    await tab1.evaluate(() => window.dispatchEvent(new Event("focus")));
    await expect(expiredAlert).toHaveCount(0);

    const patchStatuses: number[] = [];
    tab1.on("response", (res) => {
      if (
        res.request().method() === "PATCH" &&
        new URL(res.url()).pathname === `/warehouse/_records/stock/${encodeURIComponent(stockKey)}`
      ) {
        patchStatuses.push(res.status());
      }
    });

    const firstPatch = tab1.waitForResponse(
      (res) =>
        res.request().method() === "PATCH" &&
        new URL(res.url()).pathname === `/warehouse/_records/stock/${encodeURIComponent(stockKey)}`,
    );
    await tab1.getByRole("button", { name: "Lưu" }).click();
    expect((await firstPatch).status()).toBe(200);
    await expect(tab1.getByText("Đã lưu thay đổi")).toBeVisible();
    expect(patchStatuses).toEqual([200]);

    // Restore original stock right away while signed in as KITCHEN.
    await stockInput.fill(originalStock);
    const restorePatch = tab1.waitForResponse(
      (res) =>
        res.request().method() === "PATCH" &&
        new URL(res.url()).pathname === `/warehouse/_records/stock/${encodeURIComponent(stockKey)}`,
    );
    await tab1.getByRole("button", { name: "Lưu" }).click();
    expect((await restorePatch).status()).toBe(200);

    // 3. Confirmed sign-out while dirty navigates once to `/warehouse/login` without a second prompt.
    await stockInput.fill(nextStock);
    await tab1.getByRole("button", { name: /^Tài khoản/ }).click();
    await tab1.getByRole("menuitem", { name: "Đăng xuất" }).click();
    const logoutDiscardDialog = tab1.getByRole("dialog", { name: "Rời trang khi chưa lưu?" });
    await expect(logoutDiscardDialog).toBeVisible();
    expect(logoutCalls).toBe(0);
    await logoutDiscardDialog.getByRole("button", { name: "Bỏ thay đổi và rời trang" }).click();
    await expect(tab1).toHaveURL(/\/warehouse\/login$/);
    expect(logoutCalls).toBe(1);
    await expect(tab1.getByRole("dialog")).toHaveCount(0);

    // 4. Re-open dirty form as KITCHEN, then sign in as ADMIN (different account) in Tab 2 -> focus Tab 1 -> Save locks!
    await signInWarehouse(tab1, KITCHEN);
    await tab1.goto(`/warehouse/stock/${encodeURIComponent(stockKey)}/edit`);
    await expect(stockInput).toHaveValue(originalStock);
    await stockInput.fill(nextStock);

    await tab2.bringToFront();
    await tab2.goto("/warehouse");
    await signOutWarehouse(tab2);
    await signInWarehouse(tab2, ADMIN);

    await tab1.bringToFront();
    await tab1.evaluate(() => window.dispatchEvent(new Event("focus")));
    const accountChangedAlert = tab1
      .getByRole("alert")
      .filter({ hasText: "Phiên đăng nhập đã chuyển sang tài khoản khác" });
    await expect(accountChangedAlert).toBeVisible();
    await expect(accountChangedAlert.getByRole("button", { name: "Tải lại trang" })).toBeVisible();
    await expect(tab1.getByRole("button", { name: "Lưu" }).first()).toBeDisabled();
  } finally {
    await isolated.close();
  }
});
