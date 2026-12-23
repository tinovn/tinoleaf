// `Page.redirect`: a page the server sends elsewhere (a panel whose home is another page).
import { act, screen, waitFor } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { Page } from "../schema";
import { fixture, json, renderPanel, type Route } from "../test-utils/render-panel";

const pages: Route = ({ url }) => {
  if (url.pathname !== "/admin/_schema") return undefined;
  const page = url.searchParams.get("page");
  if (page === "") return json({ ...(fixture("page.home-redirect") as Page), redirect: "products" });
  if (page === "products") return json(fixture("page.shop-products-list"));
  return undefined;
};

describe("page.redirect", () => {
  it("opens the target in place of the page, which is never drawn", async () => {
    const before = window.history.length;
    const titles: string[] = [];
    const watch = new MutationObserver(() => {
      const title = document.querySelector("h1")?.textContent;
      if (title) titles.push(title);
    });
    watch.observe(document.body, { childList: true, subtree: true });
    const { router } = renderPanel("/admin", [pages]);
    await screen.findByRole("heading", { level: 1, name: "Sản phẩm" });
    watch.disconnect();
    expect(router.current()).toBe("/admin/products");
    expect(window.history.length).toBe(before);
    expect(new Set(titles)).toEqual(new Set(["Sản phẩm"]));
  });

  it("Back goes to the page before, not to the one that redirects", async () => {
    const { router } = renderPanel("/admin/orders", [pages]);
    act(() => router.navigate("/admin"));
    await waitFor(() => expect(router.current()).toBe("/admin/products"));
    act(() => window.history.back());
    await waitFor(() => expect(router.current()).toBe("/admin/orders"));
  });

  it("goes on to the first page when the target is a cluster, and Back still skips both", async () => {
    const tabs = fixture("page.tabs") as Page;
    const root: Page = { ...tabs, page: { kind: "cluster", title: "Cài đặt", can: tabs.page.can } };
    delete root.table;
    const toCluster: Route = ({ url }) => {
      if (url.pathname !== "/admin/_schema") return undefined;
      const page = url.searchParams.get("page");
      if (page === "") return json({ ...(fixture("page.home-redirect") as Page), redirect: "cai-dat" });
      if (page === "cai-dat") return json(root);
      if (page === "categories") return json(tabs);
      if (page === "products") return json(fixture("page.shop-products-list"));
      return undefined;
    };
    const { router } = renderPanel("/admin/products", [toCluster]);
    await screen.findByRole("heading", { level: 1, name: "Sản phẩm" });
    act(() => router.navigate("/admin"));
    await screen.findByRole("heading", { level: 1, name: "Danh mục" });
    expect(router.current()).toBe("/admin/categories");
    act(() => window.history.back());
    await screen.findByRole("heading", { level: 1, name: "Sản phẩm" });
    // Settled there: nothing sends the user forward again.
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(router.current()).toBe("/admin/products");
  });
});
