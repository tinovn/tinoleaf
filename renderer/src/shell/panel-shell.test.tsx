// Panel frame through the whole app: menu from `navigation`, open item by route, account menu with sign-out,
// light/dark kept, the page for an account without `view_panel`, and the brand rule (no app logo off-origin).
import { createRequire } from "node:module";
import { resolve } from "node:path";
import { act, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it } from "vitest";
import type { Boot, Page } from "../schema";
import { boot, fixture, json, renderPanel, type Route } from "../test-utils/render-panel";
import { sameOriginLogo } from "../brand/tinoleaf-logo";
import { initialsOf } from "./panel-shell";

interface AxeViolation {
  id: string;
  impact?: string | null;
  help: string;
  nodes: Array<{ target: string[] }>;
}

interface AxeRunner {
  run(
    context: Document | Element,
    options?: { runOnly?: { type: "tag"; values: string[] }; rules?: Record<string, { enabled: boolean }> },
  ): Promise<{ violations: AxeViolation[] }>;
}

const req = createRequire(resolve(process.cwd(), "package.json"));
const axe = createRequire(req.resolve("@axe-core/playwright"))("axe-core") as AxeRunner;
const WCAG_TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];

const meForbidden: Route = (req) =>
  req.url.pathname === "/admin/_me" ? json({ message: "This action is unauthorized." }, 403) : undefined;

afterEach(() => {
  window.localStorage.clear();
  delete document.documentElement.dataset.theme;
  document.documentElement.lang = "";
});

describe("panel frame", () => {
  it("builds the menu from navigation and marks the resource of the page as open", async () => {
    renderPanel("/admin/products/12/edit");
    const nav = await screen.findByRole("navigation");
    const products = await within(nav).findByRole("link", { name: /Sản phẩm/ });
    expect(products.getAttribute("href")).toBe("/admin/products");
    expect(products.getAttribute("aria-current")).toBe("page");
    expect(within(nav).getByRole("link", { name: /Tổng quan/ }).getAttribute("href")).toBe("/admin");
    expect(within(nav).getByText("Bán hàng")).toBeTruthy();
  });

  it("names the browser tab after the page and the panel, and after the panel alone once signed out", async () => {
    const user = userEvent.setup();
    const { router } = renderPanel("/admin/products");
    await screen.findByRole("heading", { level: 1, name: "Sản phẩm" });
    expect(document.title).toBe(`Sản phẩm · ${boot.panel.brand.name}`);
    act(() => router.navigate("/admin/products/create"));
    await waitFor(() => expect(document.title).toBe(`Thêm sản phẩm · ${boot.panel.brand.name}`));
    await user.click(await screen.findByRole("button", { name: /Tài khoản/ }));
    await user.click(screen.getByRole("menuitem", { name: "Đăng xuất" }));
    await waitFor(() => expect(document.title).toBe(boot.panel.brand.name));
  });

  it("a staff area may leave the staff badge out of the top bar and keeps its dark frame", async () => {
    const open = (hide: boolean) => {
      const page = structuredClone(fixture("page.shop-products-list")) as Page;
      Object.assign(page.panel, { area: "staff" }, hide && { hide_staff_badge: true });
      return renderPanel("/admin/products", [({ url }) => (url.pathname === "/admin/_schema" ? json(page) : undefined)]);
    };
    const shown = open(false);
    expect(await within(await screen.findByRole("banner")).findByText("NHÂN VIÊN")).toBeTruthy();
    shown.unmount();

    open(true);
    await screen.findByRole("heading", { level: 1, name: "Sản phẩm" });
    await waitFor(() => expect(document.querySelector("[data-area=admin]")).toBeTruthy());
    expect(within(screen.getByRole("banner")).queryByText("NHÂN VIÊN")).toBeNull();
  });

  it("signs out from the account menu: _logout, then the login page", async () => {
    const user = userEvent.setup();
    const { router, sent } = renderPanel("/admin/products");
    await user.click(await screen.findByRole("button", { name: /Tài khoản/ }));
    await user.click(screen.getByRole("menuitem", { name: "Đăng xuất" }));
    await waitFor(() => expect(router.current()).toBe("/admin/login"));
    expect(sent("POST", "_logout")).toHaveLength(1);
  });

  it("switches light and dark, and keeps the choice", async () => {
    const user = userEvent.setup();
    renderPanel("/admin/products");
    await user.click(await screen.findByRole("button", { name: "Chuyển sang giao diện tối" }));
    expect(document.documentElement.dataset.theme).toBe("dark");
    expect(window.localStorage.getItem("tinoleaf.theme")).toBe("dark");
  });

  it("switches language from the topbar segmented control without reload", async () => {
    const user = userEvent.setup();
    renderPanel("/admin/products");
    const viGroup = await screen.findByRole("tablist", { name: "Ngôn ngữ" });
    await user.click(within(viGroup).getByRole("tab", { name: "English" }));
    expect(await screen.findByRole("button", { name: "Switch to dark theme" })).toBeTruthy();
    expect(document.documentElement.lang).toBe("en");
    const enGroup = screen.getByRole("tablist", { name: "Language" });
    await user.click(within(enGroup).getByRole("tab", { name: "Tiếng Việt" }));
    expect(await screen.findByRole("button", { name: "Chuyển sang giao diện tối" })).toBeTruthy();
    expect(document.documentElement.lang).toBe("vi");
  });

  it("switches to English from the account menu without reload, and keeps it after reload", async () => {
    const user = userEvent.setup();
    const first = renderPanel("/admin/products");
    await user.click(await screen.findByRole("button", { name: /Tài khoản/ }));
    await user.click(screen.getByRole("menuitemradio", { name: "English" }));
    expect(await screen.findByRole("button", { name: "Switch to dark theme" })).toBeTruthy();
    expect(screen.getByRole("searchbox").getAttribute("placeholder")).toContain("accents optional");
    expect(document.documentElement.lang).toBe("en");
    expect(window.localStorage.getItem("tinoleaf.locale")).toBe("en");
    expect(first.sent("GET", "_schema")).toHaveLength(1);
    first.unmount();

    renderPanel("/admin/products");
    expect(await screen.findByRole("button", { name: "Switch to dark theme" })).toBeTruthy();
    expect(document.documentElement.lang).toBe("en");
  });

  it("_me 403: the no-access page with sign-out, without menu or server text", async () => {
    const user = userEvent.setup();
    const { router, sent } = renderPanel("/admin/products", [meForbidden]);
    expect(await screen.findByText("Tài khoản này không được vào khu quản trị")).toBeTruthy();
    expect(screen.queryByRole("navigation")).toBeNull();
    expect(screen.queryByText("This action is unauthorized.")).toBeNull();
    await user.click(screen.getByRole("button", { name: "Đăng xuất" }));
    await waitFor(() => expect(router.current()).toBe("/admin/login"));
    expect(sent("POST", "_logout")).toHaveLength(1);
  });

  it("compact_topbar moves language, theme, and environment into the account menu while keeping sidebar env and passing axe", async () => {
    const user = userEvent.setup();
    const compactPanel = {
      ...boot.panel,
      compact_topbar: true as const,
      environment_label: "Bản thử",
    };
    const compactBoot: Boot = { ...boot, panel: compactPanel };
    const basePage = fixture("page.shop-products-list") as Page;
    const compactSchema: Route = (r) =>
      r.url.pathname === "/admin/_schema"
        ? json({ ...basePage, panel: { ...basePage.panel, compact_topbar: true as const, environment_label: "Bản thử" } })
        : undefined;

    const view = renderPanel("/admin/products", [compactSchema], compactBoot);
    await screen.findByRole("navigation", { name: "Menu chính" });

    // Topbar omits segmented language switch, standalone theme button, and topbar EnvChip.
    expect(screen.queryByRole("tablist", { name: "Ngôn ngữ" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Chuyển sang giao diện tối" })).toBeNull();
    const header = view.container.querySelector("header")!;
    expect(header.textContent).not.toContain("Bản thử");

    // Sidebar keeps environment_label for the < 768 px drawer footer.
    const sidebar = screen.getByRole("complementary", { name: "Điều hướng" });
    expect(sidebar.textContent).toContain("Bản thử");

    // Account menu contains environment chip, theme switch, and language radio items.
    await user.click(screen.getByRole("button", { name: /^Tài khoản/ }));
    const menu = screen.getByRole("menu", { name: "Tài khoản" });
    expect(menu.textContent).toContain("Môi trường: Bản thử");
    expect(within(menu).getByRole("menuitem", { name: "Chuyển sang giao diện tối" })).toBeTruthy();
    expect(within(menu).getByRole("menuitemradio", { name: "Tiếng Việt" }).getAttribute("aria-checked")).toBe("true");
    expect(within(menu).getByRole("menuitemradio", { name: "English" }).getAttribute("aria-checked")).toBe("false");

    const lightMenuAxe = await axe.run(view.container, {
      runOnly: { type: "tag", values: WCAG_TAGS },
      rules: { "color-contrast": { enabled: false } },
    });
    expect(lightMenuAxe.violations).toEqual([]);

    // Toggle dark theme from the account menu.
    await user.click(within(menu).getByRole("menuitem", { name: "Chuyển sang giao diện tối" }));
    expect(document.documentElement.dataset.theme).toBe("dark");

    // Reopen in dark mode, verify axe, and switch language to English.
    await user.click(screen.getByRole("button", { name: /^Tài khoản/ }));
    const darkMenu = screen.getByRole("menu", { name: "Tài khoản" });
    expect(within(darkMenu).getByRole("menuitem", { name: "Chuyển sang giao diện sáng" })).toBeTruthy();
    const darkMenuAxe = await axe.run(view.container, {
      runOnly: { type: "tag", values: WCAG_TAGS },
      rules: { "color-contrast": { enabled: false } },
    });
    expect(darkMenuAxe.violations).toEqual([]);

    await user.click(within(darkMenu).getByRole("menuitemradio", { name: "English" }));
    await waitFor(() => expect(document.documentElement.lang).toBe("en"));
    expect(screen.queryByRole("tablist", { name: "Language" })).toBeNull();
  }, 15_000);
});

describe("brand", () => {
  it("uses the app logo only from this origin over http(s)", () => {
    const origin = "https://shop.test";
    expect(sameOriginLogo({ name: "Shop", logo_url: "/images/logo.svg" }, origin)).toBe(`${origin}/images/logo.svg`);
    expect(sameOriginLogo({ name: "Shop", logo_url: "https://cdn.evil.test/logo.svg" }, origin)).toBeNull();
    expect(sameOriginLogo({ name: "Shop", logo_url: "javascript:alert(1)" }, origin)).toBeNull();
    expect(sameOriginLogo({ name: "Shop" }, origin)).toBeNull();
  });

  it("makes initials from the first and last words", () => {
    expect(initialsOf("Minh Anh")).toBe("MA");
    expect(initialsOf("  lê thu hà ")).toBe("LH");
    expect(initialsOf("")).toBe("");
  });
});
