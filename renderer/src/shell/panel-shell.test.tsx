// Panel frame through the whole app: menu from `navigation`, open item by route, account menu with sign-out,
// light/dark kept, the page for an account without `view_panel`, and the brand rule (no app logo off-origin).
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it } from "vitest";
import { json, renderPanel, type Route } from "../test-utils/render-panel";
import { sameOriginLogo } from "../brand/tinoleaf-logo";
import { initialsOf } from "./panel-shell";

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
