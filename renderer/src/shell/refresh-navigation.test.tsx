// refreshNavigation(): menu badges change, the open page does not reload.
import { act, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import type { Page } from "../schema";
import { fixture, json, renderPanel, type Route } from "../test-utils/render-panel";
import { refreshNavigation } from "./refresh-navigation";

const withBadge = (name: string, badge: number): Page => {
  const page = structuredClone(fixture(name)) as Page;
  for (const item of page.navigation.flatMap((group) => group.items)) {
    if (item.page === "orders") item.badge = badge;
  }
  return page;
};

describe("refreshNavigation", () => {
  it("does nothing when no panel is mounted", async () => {
    await expect(refreshNavigation()).resolves.toBeUndefined();
  });

  it("updates the badges and leaves what is typed in the open form", async () => {
    let badge = 38;
    const routes: Route[] = [
      ({ url }) => (url.pathname === "/admin/_schema" ? json(withBadge("page.shop-products-create", badge)) : undefined),
    ];
    const { sent } = renderPanel("/admin/products/create", routes);
    const name = await screen.findByRole<HTMLInputElement>("textbox", { name: /Tên/ });
    await userEvent.type(name, "Bánh mì");
    expect(screen.getByRole("link", { name: /Đơn hàng/ }).textContent).toContain("38");

    badge = 41;
    await act(() => refreshNavigation());
    await waitFor(() => expect(screen.getByRole("link", { name: /Đơn hàng/ }).textContent).toContain("41"));
    expect(screen.getByRole("textbox", { name: /Tên/ })).toBe(name);
    expect(name.value).toBe("Bánh mì");
    expect(sent("GET", "_schema")).toHaveLength(2);
  });

  it("merges calls made while one is running into one more request", async () => {
    const { sent } = renderPanel("/admin");
    await screen.findByRole("heading", { level: 1 });
    const before = sent("GET", "_schema").length;
    await act(async () => {
      await Promise.all([refreshNavigation(), refreshNavigation(), refreshNavigation()]);
    });
    expect(sent("GET", "_schema")).toHaveLength(before + 2);
  });

  it("keeps the badges when the request fails", async () => {
    let fail = false;
    const routes: Route[] = [
      ({ url }) =>
        url.pathname !== "/admin/_schema"
          ? undefined
          : fail
            ? json({ message: "Server Error" }, 500)
            : json(withBadge("page.shop-dashboard", 38)),
    ];
    renderPanel("/admin", routes);
    await waitFor(() => expect(screen.getByRole("link", { name: /Đơn hàng/ }).textContent).toContain("38"));
    fail = true;
    await act(() => refreshNavigation());
    expect(screen.getByRole("link", { name: /Đơn hàng/ }).textContent).toContain("38");
    expect(screen.getByRole("heading", { level: 1 })).toBeTruthy();
  });
});
