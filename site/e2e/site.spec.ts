import { expect, test, type Page } from "@playwright/test";

declare global {
  interface Window {
    __cspViolations?: Array<{
      violatedDirective: string;
      effectiveDirective: string;
      blockedURI: string;
      sourceFile: string;
    }>;
  }
}

async function attachErrorCollectors(page: Page) {
  const pageErrors: string[] = [];
  const consoleErrors: string[] = [];
  page.on("pageerror", (err) => pageErrors.push(err.message));
  page.on("console", (msg) => {
    if (msg.type() === "error") consoleErrors.push(msg.text());
  });
  await page.addInitScript(() => {
    window.__cspViolations = [];
    document.addEventListener("securitypolicyviolation", (event) => {
      window.__cspViolations?.push({
        violatedDirective: event.violatedDirective,
        effectiveDirective: event.effectiveDirective,
        blockedURI: event.blockedURI,
        sourceFile: event.sourceFile,
      });
    });
  });
  return {
    async assertClean() {
      const violations = await page.evaluate(() => window.__cspViolations ?? []);
      expect(violations, "CSP violations").toEqual([]);
      expect(pageErrors, "pageerror events").toEqual([]);
      expect(consoleErrors, "console.error messages").toEqual([]);
    },
  };
}

test("docs navigation from installation to quickstart renders cleanly without pageerror", async ({ page }) => {
  const errors = await attachErrorCollectors(page);
  await page.goto("/docs/rust/0.x/getting-started/installation");
  await expect(page.locator("h1")).toHaveText("Installation");

  await page.locator("main").getByRole("link", { name: /Quickstart/ }).first().click();
  await expect(page).toHaveURL(/\/docs\/rust\/0\.x\/getting-started\/quickstart$/);
  await expect(page.locator("h1")).toHaveText("Quickstart");

  await errors.assertClean();
});

test("language switcher keeps the matching route and updates html lang on docs and home", async ({ page }) => {
  const errors = await attachErrorCollectors(page);

  await page.goto("/docs/rust/0.x/getting-started/quickstart");
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  await page.getByRole("group", { name: "Language" }).getByRole("link", { name: "Tiếng Việt" }).click();
  await expect(page).toHaveURL(/\/vi\/docs\/rust\/0\.x\/getting-started\/quickstart$/);
  await expect(page.locator("html")).toHaveAttribute("lang", "vi");
  await expect(page.locator("h1")).toHaveText("Bắt đầu nhanh");

  await page.getByRole("group", { name: "Ngôn ngữ" }).getByRole("link", { name: "English" }).click();
  await expect(page).toHaveURL(/\/docs\/rust\/0\.x\/getting-started\/quickstart$/);
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  await expect(page.locator("h1")).toHaveText("Quickstart");

  await page.goto("/");
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  await page.getByRole("group", { name: "Language" }).getByRole("link", { name: "Tiếng Việt" }).click();
  await expect(page).toHaveURL(/\/vi$/);
  await expect(page.locator("html")).toHaveAttribute("lang", "vi");
  await expect(page.locator("h1")).toHaveText("Trang quản trị cho Laravel for Rust, Laravel Go và Laravel PHP.");

  await page.getByRole("group", { name: "Ngôn ngữ" }).getByRole("link", { name: "English" }).click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  await expect(page.locator("h1")).toHaveText("Admin panels for Laravel for Rust, Laravel Go, and Laravel PHP.");

  await errors.assertClean();
});

test("Rust | Go | PHP switcher in hero updates install command, all 6 code pairs, and routes into Go/PHP Docs", async ({
  context,
  page,
}) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  const errors = await attachErrorCollectors(page);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");

  const heroStack = page.locator('[data-stack-section="hero"]');
  const pairsSection = page.locator('[data-stack-section="pairs"]');
  const pairFiles = [
    ["#panel", "src/admin/mod.rs", "admin/panel.go", "app/Providers/AdminPanelProvider.php"],
    ["#bang", "src/admin/resources/product.rs", "admin/resources/product.go", "app/Tinoleaf/Admin/Resources/ProductResource.php"],
    ["#form", "src/admin/resources/product.rs", "admin/resources/product.go", "app/Tinoleaf/Admin/Resources/ProductResource.php"],
    ["#quyen", "src/policies/product.rs", "policies/product.go", "app/Policies/ProductPolicy.php"],
    ["#so-lieu", "src/admin/dashboard.rs", "admin/dashboard.go", "app/Tinoleaf/Admin/Widgets/DashboardWidgets.php"],
    ["#kiem-thu", "tests/products.rs", "tests/feature/admin_crud_test.go", "tests/Feature/AdminCrudTest.php"],
  ] as const;

  // Default is Rust.
  await expect(heroStack.getByRole("button", { name: "Rust" })).toHaveAttribute("aria-pressed", "true");
  await expect(heroStack.getByRole("button", { name: "Go" })).toHaveAttribute("aria-pressed", "false");
  await expect(heroStack.getByRole("button", { name: "PHP" })).toHaveAttribute("aria-pressed", "false");
  await expect(heroStack.locator('[data-stack-panel="rust"]')).toBeVisible();
  await expect(heroStack.locator('[data-stack-panel="rust"]')).toContainText(
    "cargo add --git https://github.com/tinovn/tinoleaf --tag v0.2.13 tinoleaf tinoleaf-react",
  );
  await expect(heroStack.locator('[data-stack-panel="go"]')).toBeHidden();
  await expect(heroStack.locator('[data-stack-panel="php"]')).toBeHidden();

  await heroStack.getByRole("button", { name: "Copy install command" }).click();
  await expect(page.getByRole("status")).toContainText("Install command copied");
  const copiedRust = await page.evaluate(() => navigator.clipboard.readText());
  expect(copiedRust).toBe("cargo add --git https://github.com/tinovn/tinoleaf --tag v0.2.13 tinoleaf tinoleaf-react");

  for (const [id, rustFile] of pairFiles) {
    const pair = pairsSection.locator(id);
    await expect(pair.locator('[data-stack-panel="rust"]')).toBeVisible();
    await expect(pair.locator('[data-stack-panel="rust"]')).toContainText(rustFile);
    await expect(pair.locator('[data-stack-panel="go"]')).toBeHidden();
    await expect(pair.locator('[data-stack-panel="php"]')).toBeHidden();
  }

  // Switch to Go (public repo install command without GOPRIVATE).
  await heroStack.getByRole("button", { name: "Go" }).click();
  await expect(heroStack.getByRole("button", { name: "Go" })).toHaveAttribute("aria-pressed", "true");
  await expect(heroStack.getByRole("button", { name: "Rust" })).toHaveAttribute("aria-pressed", "false");
  await expect(heroStack.getByRole("button", { name: "PHP" })).toHaveAttribute("aria-pressed", "false");
  await expect(heroStack.locator('[data-stack-panel="go"]')).toBeVisible();
  await expect(heroStack.locator('[data-stack-panel="go"]')).toContainText(
    "go get github.com/tinovn/tinoleaf/go@go/v0.2.13",
  );
  await expect(heroStack.locator('[data-stack-panel="rust"]')).toBeHidden();
  await expect(heroStack.locator('[data-stack-panel="php"]')).toBeHidden();

  await heroStack.locator('[data-stack-panel="go"] button').click();
  const copiedGo = await page.evaluate(() => navigator.clipboard.readText());
  expect(copiedGo).toBe("go get github.com/tinovn/tinoleaf/go@go/v0.2.13");

  for (const [id, , goFile] of pairFiles) {
    const pair = pairsSection.locator(id);
    await expect(pair.locator('[data-stack-panel="go"]')).toBeVisible();
    await expect(pair.locator('[data-stack-panel="go"]')).toContainText(goFile);
    await expect(pair.locator('[data-stack-panel="rust"]')).toBeHidden();
    await expect(pair.locator('[data-stack-panel="php"]')).toBeHidden();
  }

  // Switch to PHP (Composer install command; no /php/admin link anywhere).
  await heroStack.getByRole("button", { name: "PHP" }).click();
  await expect(heroStack.getByRole("button", { name: "PHP" })).toHaveAttribute("aria-pressed", "true");
  await expect(heroStack.getByRole("button", { name: "Go" })).toHaveAttribute("aria-pressed", "false");
  await expect(heroStack.locator('[data-stack-panel="php"]')).toBeVisible();
  await expect(heroStack.locator('[data-stack-panel="php"]')).toContainText("composer require tinovn/tinoleaf");
  await expect(heroStack.locator('[data-stack-panel="rust"]')).toBeHidden();
  await expect(heroStack.locator('[data-stack-panel="go"]')).toBeHidden();

  await heroStack.locator('[data-stack-panel="php"] button').click();
  const copiedPhp = await page.evaluate(() => navigator.clipboard.readText());
  expect(copiedPhp).toBe("composer require tinovn/tinoleaf");

  for (const [id, , , phpFile] of pairFiles) {
    const pair = pairsSection.locator(id);
    await expect(pair.locator('[data-stack-panel="php"]')).toBeVisible();
    await expect(pair.locator('[data-stack-panel="php"]')).toContainText(phpFile);
    await expect(pair.locator('[data-stack-panel="rust"]')).toBeHidden();
    await expect(pair.locator('[data-stack-panel="go"]')).toBeHidden();
  }

  // Ensure no /php/admin link exists on Home.
  await expect(page.locator('a[href*="/php/admin"]')).toHaveCount(0);

  // Clicking Quickstart CTA on Home opens the PHP edition docs directly.
  await page.locator("#top").getByRole("link", { name: "Quickstart" }).click();
  await expect(page).toHaveURL(/\/docs\/php\/0\.x\/getting-started\/quickstart$/);
  await expect(page.locator("main")).toContainText("php artisan make:tinoleaf-resource Product --generate");

  await errors.assertClean();
});

test("PHP docs intro and Vietnamese installation render cleanly without /php/admin links", async ({ page }) => {
  const errors = await attachErrorCollectors(page);
  await page.setViewportSize({ width: 1440, height: 900 });

  await page.goto("/docs/php/0.x");
  await expect(page.locator("h1")).toHaveText("Introduction");
  await expect(page.locator("main")).toContainText("composer require tinovn/tinoleaf");
  await expect(page.locator('a[href*="/php/admin"]')).toHaveCount(0);

  await page.goto("/vi/docs/php/0.x/getting-started/installation");
  await expect(page.locator("h1")).toHaveText("Cài đặt");
  await expect(page.locator("main")).toContainText("composer require tinovn/tinoleaf");
  await expect(page.locator("main")).toContainText("php artisan tinoleaf:install");
  await expect(page.locator("main")).toContainText("cd php/examples/shop && php artisan serve");
  await expect(page.locator('a[href*="/php/admin"]')).toHaveCount(0);

  // Switch PHP -> Rust -> PHP on a shared slug.
  await page.locator("aside [data-docs-edition-picker]").click();
  await page.locator('aside [data-edition-option="rust"]').click();
  await expect(page).toHaveURL(/\/vi\/docs\/rust\/0\.x\/getting-started\/installation$/);
  await page.locator("aside [data-docs-edition-picker]").click();
  await page.locator('aside [data-edition-option="php"]').click();
  await expect(page).toHaveURL(/\/vi\/docs\/php\/0\.x\/getting-started\/installation$/);

  await errors.assertClean();
});

test("edition switcher keeps the exact page across Rust/Go and falls back to section overview when edition-only", async ({
  page,
}) => {
  const errors = await attachErrorCollectors(page);
  await page.setViewportSize({ width: 1440, height: 900 });

  await page.goto("/vi/docs/rust/0.x/resources/creating-resources");
  await expect(page.locator("h1")).toHaveText("Tạo resource");
  await expect(page.locator("main")).toContainText("cargo run -- make:tinoleaf-resource Product --generate");

  // Switch Rust -> Go on a shared slug: stays on /resources/creating-resources.
  await page.locator("aside [data-docs-edition-picker]").click();
  await page.locator('aside [data-edition-option="go"]').click();
  await expect(page).toHaveURL(/\/vi\/docs\/go\/0\.x\/resources\/creating-resources$/);
  await expect(page.locator("h1")).toHaveText("Tạo resource");
  await expect(page.locator("main")).toContainText("go run . make:tinoleaf-resource Product --generate");

  // Visit Go-only page (tables/sqlitefold), then switch Go -> Rust: falls back to section overview (/tables).
  await page.goto("/vi/docs/go/0.x/tables/sqlitefold");
  await expect(page.locator("h1")).toHaveText("Gói sqlitefold và fold");
  await page.locator("aside [data-docs-edition-picker]").click();
  await page.locator('aside [data-edition-option="rust"]').click();
  await expect(page).toHaveURL(/\/vi\/docs\/rust\/0\.x\/tables$/);
  await expect(page.locator("h1")).toHaveText("Bảng");

  await errors.assertClean();
});

test("Copy Markdown button copies companion .md content to clipboard with status notice", async ({
  context,
  page,
}) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  const errors = await attachErrorCollectors(page);

  await page.goto("/vi/docs/rust/0.x/resources");
  await expect(page.locator("[data-open-markdown]")).toHaveAttribute("href", "/vi/docs/rust/0.x/resources.md");

  await page.locator("[data-copy-markdown]").click();
  await expect(page.getByRole("status").filter({ hasText: "Đã chép nội dung Markdown" })).toBeVisible();

  const copied = await page.evaluate(() => navigator.clipboard.readText());
  expect(copied.startsWith("# Resource\n")).toBe(true);
  expect(copied).toContain("impl Resource for ProductResource");
  expect(copied).not.toContain("{{snippet:");

  await errors.assertClean();
});

test("Cmd+K / Ctrl+K opens local search, matches accent-insensitive Vietnamese, and Enter opens the page", async ({
  page,
}) => {
  const errors = await attachErrorCollectors(page);
  await page.setViewportSize({ width: 1440, height: 900 });

  await page.goto("/vi/docs/rust/0.x");
  await page.keyboard.press("Control+k");

  const dialog = page.getByRole("dialog", { name: "Tìm trong tài liệu" });
  await expect(dialog).toBeVisible();

  const searchInput = dialog.getByRole("combobox");
  await expect(searchInput).toBeFocused();
  await searchInput.fill("tim kiem khong dau");

  const firstOption = dialog.getByRole("option").first();
  await expect(firstOption).toContainText("Tìm kiếm tiếng Việt không dấu");

  await searchInput.press("Enter");
  await expect(dialog).toBeHidden();
  await expect(page).toHaveURL(/\/vi\/docs\/rust\/0\.x\/tables\/search-and-filters/);
  await expect(page.locator("h1")).toHaveText("Tìm kiếm và bộ lọc");

  await errors.assertClean();
});

test("collapsible sidebar sections toggle with keyboard Enter and Space", async ({ page }) => {
  const errors = await attachErrorCollectors(page);
  await page.setViewportSize({ width: 1440, height: 900 });

  await page.goto("/vi/docs/rust/0.x/resources");
  const resourcesToggle = page.locator('aside [data-docs-section-toggle="resources"]');
  const formsToggle = page.locator('aside [data-docs-section-toggle="forms"]');

  // Current section opens automatically; sibling sections start collapsed.
  await expect(resourcesToggle).toHaveAttribute("aria-expanded", "true");
  await expect(formsToggle).toHaveAttribute("aria-expanded", "false");

  const formsPanelId = await formsToggle.getAttribute("aria-controls");
  expect(formsPanelId).toBeTruthy();
  const formsList = page.locator(`#${formsPanelId}`);
  await expect(formsList).toBeHidden();

  await formsToggle.focus();
  await page.keyboard.press("Enter");
  await expect(formsToggle).toHaveAttribute("aria-expanded", "true");
  await expect(formsList).toBeVisible();

  await page.keyboard.press("Space");
  await expect(formsToggle).toHaveAttribute("aria-expanded", "false");
  await expect(formsList).toBeHidden();

  await errors.assertClean();
});

test("theme defaults to dark, toggles data-theme, and persists across reload with strict CSP", async ({ page }) => {
  const errors = await attachErrorCollectors(page);
  const response = await page.goto("/");
  expect(response?.headers()["content-security-policy"]).toContain("default-src 'none'");
  await expect(page.locator('head > meta[http-equiv="Content-Security-Policy"]')).toHaveCount(1);

  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");

  await page.getByRole("button", { name: "Switch to light theme" }).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");

  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");

  await page.getByRole("button", { name: "Switch to dark theme" }).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");

  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");

  await errors.assertClean();
});

test("mobile 390px has no horizontal overflow on home and across 3+ docs pages", async ({ page }) => {
  const errors = await attachErrorCollectors(page);
  await page.setViewportSize({ width: 390, height: 844 });

  for (const path of [
    "/",
    "/vi",
    "/vi/docs/rust/0.x/resources",
    "/vi/docs/rust/0.x/resources/creating-resources",
    "/vi/docs/rust/0.x/components",
    "/vi/docs/rust/0.x/forms/text-input",
    "/vi/docs/go/0.x/reference/http-contract",
    "/vi/docs/php/0.x/getting-started/installation",
    "/docs/rust/0.x/getting-started/quickstart",
  ]) {
    await page.goto(path);
    await page.evaluate(() => document.fonts.ready);
    const { scrollWidth, innerWidth } = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
    }));
    expect(scrollWidth, `overflow on ${path} (${scrollWidth} > ${innerWidth})`).toBeLessThanOrEqual(innerWidth);
  }

  // Open search modal at 390px and verify zero horizontal overflow.
  await page.goto("/vi/docs/rust/0.x/resources");
  await page.locator("main [data-docs-search-trigger]").click();
  await expect(page.getByRole("dialog", { name: "Tìm trong tài liệu" })).toBeVisible();
  const modalMetrics = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
  }));
  expect(modalMetrics.scrollWidth).toBeLessThanOrEqual(modalMetrics.innerWidth);
  await page.keyboard.press("Escape");

  // Home TOC hides below 640px; Go mode install command still fits without overflow.
  await page.goto("/vi");
  await expect(page.getByRole("navigation", { name: "Mục lục" })).toBeHidden();
  await page.locator('[data-stack-section="hero"]').getByRole("button", { name: "Go" }).click();
  const { scrollWidth, innerWidth } = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
  }));
  expect(scrollWidth, `overflow on /vi (Go) (${scrollWidth} > ${innerWidth})`).toBeLessThanOrEqual(innerWidth);

  await errors.assertClean();
});

test("FAQ expands and collapses with keyboard Enter and Space", async ({ page }) => {
  const errors = await attachErrorCollectors(page);
  await page.goto("/vi");

  const faq = page.locator("#hoi-dap");
  const firstBtn = faq.getByRole("button", { name: "Có cần biết React không?" });
  const secondBtn = faq.getByRole("button", { name: "Bản Rust, Go và PHP khác nhau thế nào?" });
  const firstPanel = page.locator("#faq-react-panel");
  const secondPanel = page.locator("#faq-diff-panel");

  await expect(firstBtn).toHaveAttribute("aria-expanded", "true");
  await expect(firstPanel).toBeVisible();
  await expect(secondBtn).toHaveAttribute("aria-expanded", "false");
  await expect(secondPanel).toBeHidden();

  await firstBtn.focus();
  await page.keyboard.press("Enter");
  await expect(firstBtn).toHaveAttribute("aria-expanded", "false");
  await expect(firstPanel).toBeHidden();

  await secondBtn.focus();
  await page.keyboard.press("Space");
  await expect(secondBtn).toHaveAttribute("aria-expanded", "true");
  await expect(secondPanel).toBeVisible();

  await page.keyboard.press("Enter");
  await expect(secondBtn).toHaveAttribute("aria-expanded", "false");
  await expect(secondPanel).toBeHidden();

  await errors.assertClean();
});

test("sticky table of contents highlights the current section while scrolling", async ({ page }) => {
  const errors = await attachErrorCollectors(page);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/vi");

  const toc = page.getByRole("navigation", { name: "Mục lục" });
  await expect(toc.getByRole("link", { name: "Giới thiệu", exact: true })).toHaveAttribute("aria-current", "location");

  for (const [sectionId, label] of [
    ["bang", "Bảng"],
    ["demo", "Panel thật"],
    ["hoi-dap", "Câu hỏi"],
  ] as const) {
    await page.evaluate((id) => {
      const el = document.getElementById(id);
      if (!el) return;
      const y = el.getBoundingClientRect().top + window.scrollY - 84;
      window.scrollTo(0, y);
    }, sectionId);
    await expect(toc.getByRole("link", { name: label, exact: true })).toHaveAttribute("aria-current", "location");
  }

  await errors.assertClean();
});

test("prefers-reduced-motion: reduce shows full install command and all 6 live columns immediately", async ({
  page,
}) => {
  const errors = await attachErrorCollectors(page);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/vi");

  await expect(page.locator('[data-typed-install="rust"]')).toHaveText(
    "cargo add --git https://github.com/tinovn/tinoleaf --tag v0.2.13 tinoleaf tinoleaf-react",
  );
  await expect(page.locator("[data-live-columns-shown]")).toHaveAttribute("data-live-columns-shown", "6");
  await expect(page.locator("[data-live-columns-shown]")).toHaveText("6 / 6 cột");

  await page.locator('[data-stack-section="hero"]').getByRole("button", { name: "Go" }).click();
  await expect(page.locator('[data-typed-install="go"]')).toHaveText(
    "go get github.com/tinovn/tinoleaf/go@go/v0.2.13",
  );
  await expect(page.locator("[data-live-columns-shown]")).toHaveAttribute("data-live-columns-shown", "6");

  await page.locator('[data-stack-section="hero"]').getByRole("button", { name: "PHP" }).click();
  await expect(page.locator('[data-typed-install="php"]')).toHaveText("composer require tinovn/tinoleaf");
  await expect(page.locator("[data-live-columns-shown]")).toHaveAttribute("data-live-columns-shown", "6");

  await errors.assertClean();
});

test("raw static HTML without JS contains SEO tags, pre-highlighted code, .md exports, llms.txt, search JSON, sitemap, robots, 404, and 301 redirects", async ({
  request,
}) => {
  const res = await request.get("/vi/docs/rust/0.x/getting-started/quickstart");
  expect(res.status()).toBe(200);
  const html = await res.text();
  const head = html.slice(0, html.indexOf("</head>") + 7);
  expect(html).toMatch(/<html\b[^>]*\blang="vi"/);
  expect(html).toMatch(/<h1\b[^>]*>Bắt đầu nhanh<\/h1>/);
  expect(html).toContain("text-tok-kw");
  expect(head).toContain(
    '<link rel="canonical" href="https://tinoleaf.tino.page/vi/docs/rust/0.x/getting-started/quickstart"',
  );
  expect(head).toMatch(
    /<link\b[^>]*rel="alternate"[^>]*hreflang="en"[^>]*href="https:\/\/tinoleaf\.tino\.page\/docs\/rust\/0\.x\/getting-started\/quickstart"/i,
  );
  expect(head).toMatch(
    /<link\b[^>]*rel="alternate"[^>]*hreflang="vi"[^>]*href="https:\/\/tinoleaf\.tino\.page\/vi\/docs\/rust\/0\.x\/getting-started\/quickstart"/i,
  );
  expect(head).toMatch(
    /<link\b[^>]*rel="alternate"[^>]*hreflang="x-default"[^>]*href="https:\/\/tinoleaf\.tino\.page\/docs\/rust\/0\.x\/getting-started\/quickstart"/i,
  );
  expect(head).toContain('property="og:locale" content="vi_VN"');
  expect(head).toContain('name="twitter:card" content="summary"');
  expect(head).toMatch(/<script\s+src="\/theme-init\.js"\s*><\/script>/);

  // Companion .md file and /llms.txt.
  const mdRes = await request.get("/docs/rust/0.x/resources.md");
  expect(mdRes.status()).toBe(200);
  expect(mdRes.headers()["content-type"]).toContain("text/markdown");
  expect((await mdRes.text()).startsWith("# Resources\n")).toBe(true);

  const llmsRes = await request.get("/llms.txt");
  expect(llmsRes.status()).toBe(200);
  const llmsTxt = await llmsRes.text();
  expect(llmsTxt).toContain("https://tinoleaf.tino.page/docs/rust/0.x/resources.md");
  expect(llmsTxt).toContain("https://tinoleaf.tino.page/docs/go/0.x/resources.md");
  expect(llmsTxt).toContain("https://tinoleaf.tino.page/docs/php/0.x/resources.md");

  const searchRes = await request.get("/docs/search/vi-rust.json");
  expect(searchRes.status()).toBe(200);
  const searchEntries = (await searchRes.json()) as unknown[];
  expect(searchEntries.length).toBeGreaterThanOrEqual(85);

  const phpSearchRes = await request.get("/docs/search/vi-php.json");
  expect(phpSearchRes.status()).toBe(200);
  const phpSearchEntries = (await phpSearchRes.json()) as unknown[];
  expect(phpSearchEntries.length).toBeGreaterThanOrEqual(85);

  // PHP component library raw HTML renders PHP builder names and no /php/admin link.
  const phpCompRes = await request.get("/vi/docs/php/0.x/components");
  expect(phpCompRes.status()).toBe(200);
  const phpCompHtml = await phpCompRes.text();
  expect(phpCompHtml).toContain("HasManyRelation / BelongsToManyRelation");
  expect(phpCompHtml).toContain("Table::editAction");
  expect(phpCompHtml).not.toContain("/php/admin");

  // Component showcase raw HTML includes pre-rendered component state before JS executes.
  const showcaseRes = await request.get("/vi/docs/rust/0.x/forms/text-input");
  expect(showcaseRes.status()).toBe(200);
  const showcaseHtml = await showcaseRes.text();
  expect(showcaseHtml).toContain("data-component-showcase");
  expect(showcaseHtml).toContain("Bánh kem dâu 20 cm");
  expect(showcaseHtml).toContain("BK-0142");

  // Home raw HTML defaults to dark, contains Rust, Go, and PHP install commands, GitHub link, and FAQ answers.
  const homeHtml = await (await request.get("/")).text();
  expect(homeHtml).toMatch(/<html\b[^>]*\bdata-theme="dark"/);
  expect(homeHtml).toContain("Admin panels for Laravel for Rust, Laravel Go, and Laravel PHP.");
  expect(homeHtml).toContain("cargo add --git https://github.com/tinovn/tinoleaf --tag v0.2.13 tinoleaf tinoleaf-react");
  expect(homeHtml).toContain("go get github.com/tinovn/tinoleaf/go@go/v0.2.13");
  expect(homeHtml).toContain("composer require tinovn/tinoleaf");
  expect(homeHtml).not.toContain("GOPRIVATE");
  expect(homeHtml).not.toContain("/php/admin");
  expect(homeHtml).toContain("https://github.com/tinovn/tinoleaf");
  expect(homeHtml).toContain("src/admin/resources/product.rs");
  expect(homeHtml).toContain("admin/resources/product.go");
  expect(homeHtml).toContain("app/Tinoleaf/Admin/Resources/ProductResource.php");
  expect(homeHtml).toContain("text-tok-kw");
  expect(homeHtml).toContain("text-tok-str");
  expect(homeHtml).toMatch(/data-stack-panel="go"[^>]*\bhidden(?:="")?/);
  expect(homeHtml).toMatch(/data-stack-panel="php"[^>]*\bhidden(?:="")?/);
  expect(homeHtml).toContain("Two live Shop demos run at /rust/admin and /go/admin");
  expect(homeHtml).toMatch(/id="faq-demo-panel"[^>]*\bhidden(?:="")?/);

  const viHomeHtml = await (await request.get("/vi")).text();
  expect(viHomeHtml).toContain("Trang quản trị cho Laravel for Rust, Laravel Go và Laravel PHP.");
  expect(viHomeHtml).toContain("github.com/tinovn/tinoleaf");

  // Sitemap & robots.
  const sitemapRes = await request.get("/sitemap.xml");
  expect(sitemapRes.status()).toBe(200);
  const sitemap = await sitemapRes.text();
  expect(sitemap).toContain("<loc>https://tinoleaf.tino.page/</loc>");
  expect(sitemap).toContain("<loc>https://tinoleaf.tino.page/vi</loc>");
  expect(sitemap).toContain("<loc>https://tinoleaf.tino.page/vi/docs/rust/0.x/resources</loc>");
  expect(sitemap).toContain("<loc>https://tinoleaf.tino.page/vi/docs/go/0.x/resources</loc>");
  expect(sitemap).toContain("<loc>https://tinoleaf.tino.page/vi/docs/php/0.x/resources</loc>");

  const robotsRes = await request.get("/robots.txt");
  expect(robotsRes.status()).toBe(200);
  const robots = await robotsRes.text();
  expect(robots).toContain("Sitemap: https://tinoleaf.tino.page/sitemap.xml");
  expect(robots).toContain("Disallow: /rust/");
  expect(robots).toContain("Disallow: /go/");

  // Real 404 pages (English and Vietnamese).
  const en404 = await request.get("/does-not-exist");
  expect(en404.status()).toBe(404);
  expect(await en404.text()).toMatch(/<html\b[^>]*\blang="en"/);

  const vi404 = await request.get("/vi/does-not-exist");
  expect(vi404.status()).toBe(404);
  const vi404Html = await vi404.text();
  expect(vi404Html).toMatch(/<html\b[^>]*\blang="vi"/);
  expect(vi404Html).toContain("Không tìm thấy trang");

  // Nginx-equivalent 301 redirects from legacy URLs.
  for (const [from, to] of [
    ["/vi/", "/vi"],
    ["/docs", "/docs/rust/0.x"],
    ["/vi/docs", "/vi/docs/rust/0.x"],
    ["/docs/installation", "/docs/rust/0.x/getting-started/installation"],
    ["/vi/docs/quickstart", "/vi/docs/rust/0.x/getting-started/quickstart"],
    ["/docs/resources", "/docs/rust/0.x/resources"],
    ["/vi/docs/commands", "/vi/docs/rust/0.x/reference/commands"],
  ] as const) {
    const redir = await request.get(from, { maxRedirects: 0 });
    expect(redir.status(), `redirect status for ${from}`).toBe(301);
    expect(redir.headers()["location"]).toBe(to);
  }
});

test("component library opens live component showcase where typing and independent light/dark toggle work under strict CSP", async ({
  page,
}) => {
  const errors = await attachErrorCollectors(page);
  await page.setViewportSize({ width: 1440, height: 900 });

  await page.goto("/vi/docs/rust/0.x/components");
  await expect(page.locator("h1")).toHaveText("Thư viện component");
  await expect(page.locator("[data-gallery-card]")).toHaveCount(47);
  await expect(page.locator('[data-gallery-card="relation-manager"]')).toBeVisible();
  await expect(page.locator('[data-gallery-card="custom-page"]')).toBeVisible();
  await expect(page.locator('[data-gallery-card="action-export-csv"]')).toBeVisible();
  await expect(page.locator('[data-gallery-card="action-import-csv"]')).toBeVisible();
  await expect(page.locator('[data-gallery-card="widget-chart"]')).toBeVisible();
  await expect(page.locator('[data-gallery-card="action-restore"]')).toBeVisible();
  await expect(page.locator('[data-gallery-card="action-force-delete"]')).toBeVisible();
  await expect(page.locator('[data-gallery-card="entry-text"]')).toBeVisible();
  await expect(page.locator('[data-gallery-card="layout-tabs"]')).toBeVisible();
  await expect(page.locator('[data-gallery-card="layout-fieldset"]')).toBeVisible();

  await page.locator('[data-gallery-card="field-text"]').click();
  await expect(page).toHaveURL(/\/vi\/docs\/rust\/0\.x\/forms\/text-input$/);
  await expect(page.locator("h1")).toHaveText("TextInput");

  const surface = page.locator("[data-showcase-surface]");
  const themeBtn = page.locator("[data-showcase-theme-toggle]");
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await expect(surface).toHaveAttribute("data-theme", "dark");

  // Toggle preview theme independently without mutating page-level html[data-theme].
  await themeBtn.click();
  await expect(surface).toHaveAttribute("data-theme", "light");
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");

  await themeBtn.click();
  await expect(surface).toHaveAttribute("data-theme", "dark");

  // Type into the rendered field and verify reactive control + JSON value preview update.
  const nameInput = surface.getByLabel(/Tên sản phẩm/);
  await expect(nameInput).toHaveValue("Bánh kem dâu 20 cm");
  await nameInput.fill("Bánh mì phô mai");
  await expect(nameInput).toHaveValue("Bánh mì phô mai");
  await expect(page.locator("[data-showcase-json]")).toContainText("Bánh mì phô mai");

  // Visit an infolist entry showcase and verify interactive state updates under strict CSP.
  await page.goto("/vi/docs/rust/0.x/infolists/badge-entry");
  await expect(page.locator("h1")).toHaveText("BadgeEntry");
  const badgeSurface = page.locator("[data-showcase-surface]");
  await expect(badgeSurface).toContainText("Chờ xử lý");
  await badgeSurface.getByRole("button", { name: "Hoàn tất" }).click();
  await expect(page.locator("[data-showcase-json]")).toContainText('"done"');

  await errors.assertClean();
});

test("four new field showcase pages (MultiSelect, CheckboxList, Radio, TagsInput) render and respond cleanly", async ({
  page,
}) => {
  const errors = await attachErrorCollectors(page);
  await page.setViewportSize({ width: 1440, height: 900 });

  await page.goto("/vi/docs/rust/0.x/forms/multi-select");
  await expect(page.locator("h1")).toHaveText("MultiSelect");
  const multiSurface = page.locator("[data-showcase-surface]");
  await multiSurface.getByRole("combobox", { name: "Chất gây dị ứng" }).click();
  await page.getByRole("option", { name: "Hạt" }).click();
  await expect(page.locator("[data-showcase-json]")).toContainText('"nut"');

  await page.goto("/vi/docs/rust/0.x/forms/checkbox-list");
  await expect(page.locator("h1")).toHaveText("CheckboxList");
  const checkSurface = page.locator("[data-showcase-surface]");
  await checkSurface.getByRole("button", { name: "Chọn tất cả" }).click();
  await expect(page.locator("[data-showcase-json]")).toContainText('"wholesale"');

  await page.goto("/vi/docs/rust/0.x/forms/radio");
  await expect(page.locator("h1")).toHaveText("Radio");
  const radioSurface = page.locator("[data-showcase-surface]");
  await radioSurface.getByRole("radio", { name: /Mới/ }).click();
  await expect(page.locator("[data-showcase-json]")).toContainText('"tier":"new"');

  await page.goto("/vi/docs/rust/0.x/forms/tags-input");
  await expect(page.locator("h1")).toHaveText("TagsInput");
  const tagsSurface = page.locator("[data-showcase-surface]");
  const tagBox = tagsSurface.getByRole("textbox", { name: "Tuỳ chọn kèm theo" });
  await tagBox.fill("Đá khô");
  await tagBox.press("Enter");
  await expect(page.locator("[data-showcase-json]")).toContainText("Đá khô");

  await errors.assertClean();
});

test("layout showcase pages (Tabs and Fieldset) render and respond cleanly", async ({ page }) => {
  const errors = await attachErrorCollectors(page);
  await page.setViewportSize({ width: 1440, height: 900 });

  await page.goto("/vi/docs/rust/0.x/forms/tabs");
  await expect(page.locator("h1")).toHaveText("Tabs");
  const tabsSurface = page.locator("[data-showcase-surface]");
  await tabsSurface.getByRole("tab", { name: "Mô tả & Tuỳ chọn" }).click();
  await expect(page.locator("[data-showcase-json]")).toContainText('"active_tab":"hien-thi"');
  await tabsSurface.getByRole("button", { name: "Thử lỗi ở Tab 1" }).click();
  const tab1 = tabsSurface.getByRole("tab", { name: /Thông tin & Giá/ });
  await expect(tab1).toHaveAttribute("aria-selected", "true");
  await expect(tab1).toContainText("1 lỗi");

  await page.goto("/vi/docs/rust/0.x/forms/fieldset");
  await expect(page.locator("h1")).toHaveText("Fieldset");
  const fsSurface = page.locator("[data-showcase-surface]");
  const group = fsSurface.getByRole("group", { name: "Giá & Tồn kho" });
  await expect(group).toBeVisible();
  const stockBox = group.getByRole("textbox", { name: "Tồn kho" });
  await stockBox.fill("48");
  await expect(page.locator("[data-showcase-json]")).toContainText('"stock":48');

  await errors.assertClean();
});
