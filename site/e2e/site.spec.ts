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
  await page.goto("/docs/installation");
  await expect(page.locator("h1")).toHaveText("Installation");

  await page.locator("main").getByRole("link", { name: /Quickstart/ }).first().click();
  await expect(page).toHaveURL(/\/docs\/quickstart$/);
  await expect(page.locator("h1")).toHaveText("Quickstart");

  await errors.assertClean();
});

test("language switcher keeps the matching route and updates html lang on docs and home", async ({ page }) => {
  const errors = await attachErrorCollectors(page);

  await page.goto("/docs/quickstart");
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  await page.getByRole("group", { name: "Language" }).getByRole("link", { name: "Tiếng Việt" }).click();
  await expect(page).toHaveURL(/\/vi\/docs\/quickstart$/);
  await expect(page.locator("html")).toHaveAttribute("lang", "vi");
  await expect(page.locator("h1")).toHaveText("Bắt đầu nhanh");

  await page.getByRole("group", { name: "Ngôn ngữ" }).getByRole("link", { name: "English" }).click();
  await expect(page).toHaveURL(/\/docs\/quickstart$/);
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  await expect(page.locator("h1")).toHaveText("Quickstart");

  await page.goto("/");
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  await page.getByRole("group", { name: "Language" }).getByRole("link", { name: "Tiếng Việt" }).click();
  await expect(page).toHaveURL(/\/vi$/);
  await expect(page.locator("html")).toHaveAttribute("lang", "vi");
  await expect(page.locator("h1")).toHaveText("Trang quản trị cho Laravel for Rust và Laravel Go.");

  await page.getByRole("group", { name: "Ngôn ngữ" }).getByRole("link", { name: "English" }).click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  await expect(page.locator("h1")).toHaveText("Admin panels for Laravel for Rust and Laravel Go.");

  await errors.assertClean();
});

test("Rust | Go switcher in hero updates install command, all 6 code pairs, and persists into Docs", async ({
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
    ["#panel", "src/admin/mod.rs", "admin/panel.go"],
    ["#bang", "src/admin/resources/product.rs", "admin/resources/product.go"],
    ["#form", "src/admin/resources/product.rs", "admin/resources/product.go"],
    ["#quyen", "src/policies/product.rs", "policies/product.go"],
    ["#so-lieu", "src/admin/dashboard.rs", "admin/dashboard.go"],
    ["#kiem-thu", "tests/products.rs", "tests/feature/admin_crud_test.go"],
  ] as const;

  // Default is Rust.
  await expect(heroStack.getByRole("button", { name: "Rust" })).toHaveAttribute("aria-pressed", "true");
  await expect(heroStack.getByRole("button", { name: "Go" })).toHaveAttribute("aria-pressed", "false");
  await expect(heroStack.locator('[data-stack-panel="rust"]')).toBeVisible();
  await expect(heroStack.locator('[data-stack-panel="rust"]')).toContainText(
    "cargo add --git https://github.com/tinovn/tinoleaf --tag v0.1.0 tinoleaf tinoleaf-react",
  );
  await expect(heroStack.locator('[data-stack-panel="go"]')).toBeHidden();

  // Copy button writes the Rust install command to clipboard and shows a toast notice.
  await heroStack.getByRole("button", { name: "Copy install command" }).click();
  await expect(page.getByRole("status")).toContainText("Install command copied");
  const copiedRust = await page.evaluate(() => navigator.clipboard.readText());
  expect(copiedRust).toBe("cargo add --git https://github.com/tinovn/tinoleaf --tag v0.1.0 tinoleaf tinoleaf-react");

  for (const [id, rustFile] of pairFiles) {
    const pair = pairsSection.locator(id);
    await expect(pair.locator('[data-stack-panel="rust"]')).toBeVisible();
    await expect(pair.locator('[data-stack-panel="rust"]')).toContainText(rustFile);
    await expect(pair.locator('[data-stack-panel="go"]')).toBeHidden();
  }

  // Switch to Go.
  await heroStack.getByRole("button", { name: "Go" }).click();
  await expect(heroStack.getByRole("button", { name: "Go" })).toHaveAttribute("aria-pressed", "true");
  await expect(heroStack.getByRole("button", { name: "Rust" })).toHaveAttribute("aria-pressed", "false");
  await expect(heroStack.locator('[data-stack-panel="go"]')).toBeVisible();
  await expect(heroStack.locator('[data-stack-panel="go"]')).toContainText(
    "GOPRIVATE=github.com/tinovn go get github.com/tinovn/tinoleaf/go@go/v0.1.0",
  );
  await expect(heroStack.locator('[data-stack-panel="rust"]')).toBeHidden();

  await heroStack.locator('[data-stack-panel="go"] button').click();
  const copiedGo = await page.evaluate(() => navigator.clipboard.readText());
  expect(copiedGo).toBe("GOPRIVATE=github.com/tinovn go get github.com/tinovn/tinoleaf/go@go/v0.1.0");

  for (const [id, , goFile] of pairFiles) {
    const pair = pairsSection.locator(id);
    await expect(pair.locator('[data-stack-panel="go"]')).toBeVisible();
    await expect(pair.locator('[data-stack-panel="go"]')).toContainText(goFile);
    await expect(pair.locator('[data-stack-panel="rust"]')).toBeHidden();
  }

  // Selection persists across navigation into Docs.
  await page.goto("/docs/installation");
  await expect(page.locator("main").getByRole("tab", { name: "Go" }).first()).toHaveAttribute("aria-selected", "true");
  await expect(page.locator("main")).toContainText("go run . tinoleaf:install");

  await errors.assertClean();
});

test("theme defaults to dark, toggles data-theme, and persists across reload with strict CSP", async ({ page }) => {
  const errors = await attachErrorCollectors(page);
  const response = await page.goto("/");
  expect(response?.headers()["content-security-policy"]).toContain("default-src 'none'");
  await expect(page.locator('head > meta[http-equiv="Content-Security-Policy"]')).toHaveCount(1);

  // Default theme is dark when the user has not chosen yet.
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

test("mobile 390px has no horizontal overflow on home and docs", async ({ page }) => {
  const errors = await attachErrorCollectors(page);
  await page.setViewportSize({ width: 390, height: 844 });

  for (const path of ["/", "/vi", "/docs/quickstart", "/vi/docs/quickstart"]) {
    await page.goto(path);
    await page.evaluate(() => document.fonts.ready);
    const { scrollWidth, innerWidth } = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
    }));
    expect(scrollWidth, `overflow on ${path} (${scrollWidth} > ${innerWidth})`).toBeLessThanOrEqual(innerWidth);
  }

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
  const secondBtn = faq.getByRole("button", { name: "Bản Rust và bản Go khác nhau thế nào?" });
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
    "cargo add --git https://github.com/tinovn/tinoleaf --tag v0.1.0 tinoleaf tinoleaf-react",
  );
  await expect(page.locator("[data-live-columns-shown]")).toHaveAttribute("data-live-columns-shown", "6");
  await expect(page.locator("[data-live-columns-shown]")).toHaveText("6 / 6 cột");

  await page.locator('[data-stack-section="hero"]').getByRole("button", { name: "Go" }).click();
  await expect(page.locator('[data-typed-install="go"]')).toHaveText(
    "GOPRIVATE=github.com/tinovn go get github.com/tinovn/tinoleaf/go@go/v0.1.0",
  );
  await expect(page.locator("[data-live-columns-shown]")).toHaveAttribute("data-live-columns-shown", "6");

  await errors.assertClean();
});

test("raw static HTML without JS contains SEO tags, highlighted code, both stacks, FAQ answers, sitemap, robots and real 404", async ({
  request,
}) => {
  const res = await request.get("/vi/docs/quickstart");
  expect(res.status()).toBe(200);
  const html = await res.text();
  const head = html.slice(0, html.indexOf("</head>") + 7);
  expect(html).toMatch(/<html\b[^>]*\blang="vi"/);
  expect(html).toMatch(/<h1\b[^>]*>Bắt đầu nhanh<\/h1>/);
  expect(head).toContain('<link rel="canonical" href="https://tinoleaf.tino.page/vi/docs/quickstart"');
  expect(head).toMatch(
    /<link\b[^>]*rel="alternate"[^>]*hreflang="en"[^>]*href="https:\/\/tinoleaf\.tino\.page\/docs\/quickstart"/i,
  );
  expect(head).toMatch(
    /<link\b[^>]*rel="alternate"[^>]*hreflang="vi"[^>]*href="https:\/\/tinoleaf\.tino\.page\/vi\/docs\/quickstart"/i,
  );
  expect(head).toMatch(
    /<link\b[^>]*rel="alternate"[^>]*hreflang="x-default"[^>]*href="https:\/\/tinoleaf\.tino\.page\/docs\/quickstart"/i,
  );
  expect(head).toContain('property="og:locale" content="vi_VN"');
  expect(head).toContain('name="twitter:card" content="summary"');
  expect(head).toMatch(/<script\s+src="\/theme-init\.js"\s*><\/script>/);

  // Home raw HTML defaults to dark, contains both Rust and Go commands/samples, syntax tokens, and all FAQ answers.
  const homeHtml = await (await request.get("/")).text();
  expect(homeHtml).toMatch(/<html\b[^>]*\bdata-theme="dark"/);
  expect(homeHtml).toContain("Admin panels for Laravel for Rust and Laravel Go.");
  expect(homeHtml).toContain("cargo add --git https://github.com/tinovn/tinoleaf --tag v0.1.0 tinoleaf tinoleaf-react");
  expect(homeHtml).toContain("GOPRIVATE=github.com/tinovn go get github.com/tinovn/tinoleaf/go@go/v0.1.0");
  expect(homeHtml).toContain("src/admin/resources/product.rs");
  expect(homeHtml).toContain("admin/resources/product.go");
  expect(homeHtml).toContain("text-tok-kw");
  expect(homeHtml).toContain("text-tok-str");
  expect(homeHtml).toMatch(/data-stack-panel="go"[^>]*\bhidden(?:="")?/);
  expect(homeHtml).toContain("Two live Shop demos run at /rust/admin and /go/admin");
  expect(homeHtml).toMatch(/id="faq-demo-panel"[^>]*\bhidden(?:="")?/);

  const viHomeHtml = await (await request.get("/vi")).text();
  expect(viHomeHtml).toContain("Trang quản trị cho Laravel for Rust và Laravel Go.");
  expect(viHomeHtml).toContain("Hai bản Shop chạy thật ở /rust/admin và /go/admin");

  // Sitemap & robots.
  const sitemapRes = await request.get("/sitemap.xml");
  expect(sitemapRes.status()).toBe(200);
  const sitemap = await sitemapRes.text();
  expect(sitemap).toContain("<loc>https://tinoleaf.tino.page/</loc>");
  expect(sitemap).toContain("<loc>https://tinoleaf.tino.page/vi</loc>");
  expect(sitemap).toContain("<loc>https://tinoleaf.tino.page/vi/docs/quickstart</loc>");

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

  // Nginx-equivalent redirects.
  for (const [from, to] of [
    ["/vi/", "/vi"],
    ["/docs", "/docs/installation"],
    ["/vi/docs", "/vi/docs/installation"],
  ] as const) {
    const redir = await request.get(from, { maxRedirects: 0 });
    expect(redir.status(), `redirect status for ${from}`).toBe(301);
    expect(redir.headers()["location"]).toBe(to);
  }
});
