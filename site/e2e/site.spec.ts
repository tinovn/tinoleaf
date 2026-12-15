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
  await page.getByRole("tablist", { name: "Language" }).getByRole("tab", { name: "Tiếng Việt" }).click();
  await expect(page).toHaveURL(/\/vi\/docs\/quickstart$/);
  await expect(page.locator("html")).toHaveAttribute("lang", "vi");
  await expect(page.locator("h1")).toHaveText("Bắt đầu nhanh");

  await page.getByRole("tablist", { name: "Ngôn ngữ" }).getByRole("tab", { name: "English" }).click();
  await expect(page).toHaveURL(/\/docs\/quickstart$/);
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  await expect(page.locator("h1")).toHaveText("Quickstart");

  await page.goto("/");
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  await page.getByRole("tablist", { name: "Language" }).getByRole("tab", { name: "Tiếng Việt" }).click();
  await expect(page).toHaveURL(/\/vi$/);
  await expect(page.locator("html")).toHaveAttribute("lang", "vi");
  await expect(page.locator("h1")).toHaveText("Trang quản trị cho Laravel for Rust và Laravel Go");

  await page.getByRole("tablist", { name: "Ngôn ngữ" }).getByRole("tab", { name: "English" }).click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.locator("html")).toHaveAttribute("lang", "en");

  await errors.assertClean();
});

test("Rust | Go switcher updates Home install/code/steps and persists into Docs", async ({ page }) => {
  const errors = await attachErrorCollectors(page);
  await page.goto("/");

  const heroStack = page.locator('[data-stack-section="hero"]');
  const codeSection = page.locator('[data-stack-section="code"]');
  const quickSection = page.locator('[data-stack-section="quick"]');

  // Default is Rust.
  await expect(heroStack.locator('[data-stack-panel="rust"]')).toBeVisible();
  await expect(heroStack.locator('[data-stack-panel="go"]')).toBeHidden();
  await expect(codeSection.locator('[data-stack-panel="rust"]')).toContainText("examples/shop/src/admin/resources/product.rs");
  await expect(quickSection.locator('[data-stack-panel="rust"]')).toContainText("cargo run -- tinoleaf:install");

  // Expand and collapse the code sample.
  const expandButton = codeSection.locator('[data-stack-panel="rust"]').getByRole("button", { name: "Show full code" });
  await expect(expandButton).toHaveAttribute("aria-expanded", "false");
  await expandButton.click();
  await expect(codeSection.locator('[data-stack-panel="rust"]').getByRole("button", { name: "Collapse" })).toHaveAttribute(
    "aria-expanded",
    "true",
  );

  // Switch to Go.
  await heroStack.getByRole("tab", { name: "Go" }).click();
  await expect(heroStack.locator('[data-stack-panel="go"]')).toBeVisible();
  await expect(heroStack.locator('[data-stack-panel="go"]')).toContainText("go get github.com/tinovn/tinoleaf/go@go/v0.1.0");
  await expect(heroStack.locator('[data-stack-panel="rust"]')).toBeHidden();
  await expect(codeSection.locator('[data-stack-panel="go"]')).toBeVisible();
  await expect(codeSection.locator('[data-stack-panel="go"]')).toContainText("go/examples/shop/admin/resources/product.go");
  await expect(quickSection.locator('[data-stack-panel="go"]')).toBeVisible();
  await expect(quickSection.locator('[data-stack-panel="go"]')).toContainText("go run . tinoleaf:install");

  // Selection persists across navigation into Docs.
  await page.goto("/docs/installation");
  await expect(page.locator("main").getByRole("tab", { name: "Go" }).first()).toHaveAttribute("aria-selected", "true");
  await expect(page.locator("main")).toContainText("go run . tinoleaf:install");

  await errors.assertClean();
});

test("dark theme persists across reload with strict CSP headers and meta hashes", async ({ page }) => {
  const errors = await attachErrorCollectors(page);
  const response = await page.goto("/");
  expect(response?.headers()["content-security-policy"]).toContain("default-src 'none'");
  await expect(page.locator('head > meta[http-equiv="Content-Security-Policy"]')).toHaveCount(1);

  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  await page.getByRole("button", { name: "Switch between light and dark" }).click();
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

  // Also check Home in Go mode at 390px (long GOPRIVATE go get command).
  await page.goto("/");
  await page.locator('[data-stack-section="hero"]').getByRole("tab", { name: "Go" }).click();
  const { scrollWidth, innerWidth } = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
  }));
  expect(scrollWidth, `overflow on / (Go) (${scrollWidth} > ${innerWidth})`).toBeLessThanOrEqual(innerWidth);

  await errors.assertClean();
});

test("raw static HTML without JS contains SEO tags, content, both stacks, sitemap, robots and real 404", async ({
  request,
}) => {
  const res = await request.get("/vi/docs/quickstart");
  expect(res.status()).toBe(200);
  const html = await res.text();
  const head = html.slice(0, html.indexOf("</head>") + 7);
  expect(html).toMatch(/<html\b[^>]*\blang="vi"/);
  expect(html).toMatch(/<h1\b[^>]*>Bắt đầu nhanh<\/h1>/);
  expect(head).toContain('<link rel="canonical" href="https://tinoleaf.tino.page/vi/docs/quickstart"');
  expect(head).toMatch(/<link\b[^>]*rel="alternate"[^>]*hreflang="en"[^>]*href="https:\/\/tinoleaf\.tino\.page\/docs\/quickstart"/i);
  expect(head).toMatch(/<link\b[^>]*rel="alternate"[^>]*hreflang="vi"[^>]*href="https:\/\/tinoleaf\.tino\.page\/vi\/docs\/quickstart"/i);
  expect(head).toMatch(/<link\b[^>]*rel="alternate"[^>]*hreflang="x-default"[^>]*href="https:\/\/tinoleaf\.tino\.page\/docs\/quickstart"/i);
  expect(head).toContain('property="og:locale" content="vi_VN"');
  expect(head).toContain('name="twitter:card" content="summary"');
  expect(head).toMatch(/<script\s+src="\/theme-init\.js"\s*><\/script>/);

  // Home raw HTML contains both Rust and Go commands/samples (with Go hidden).
  const homeHtml = await (await request.get("/")).text();
  expect(homeHtml).toContain("Admin panels for Laravel for Rust and Laravel Go");
  expect(homeHtml).toContain("cargo add --git https://github.com/tinovn/tinoleaf --tag v0.1.0 tinoleaf tinoleaf-react");
  expect(homeHtml).toContain("GOPRIVATE=github.com/tinovn go get github.com/tinovn/tinoleaf/go@go/v0.1.0");
  expect(homeHtml).toContain("examples/shop/src/admin/resources/product.rs");
  expect(homeHtml).toContain("go/examples/shop/admin/resources/product.go");
  expect(homeHtml).toMatch(/data-stack-panel="go"[^>]*\bhidden(?:="")?/);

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
