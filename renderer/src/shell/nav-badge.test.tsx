// Counts of the menu, of cluster tabs and of the cluster column: `NavItem.badge_color` and "99+".
import { screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { Color, NavItem, Page } from "../schema";
import { fixture, json, renderPanel } from "../test-utils/render-panel";
import { badgeText, badgeTones } from "./nav-badge";

const TONE: Array<[Color, string]> = [
  ["success", "ok"],
  ["warning", "warn"],
  ["danger", "bad"],
  ["info", "info"],
  ["neutral", "off"],
];

/** page.tabs.json with these badge fields on the "Cài đặt" menu item and on the second entry of its cluster. */
function open(badge: Partial<NavItem>, layout: "tabs" | "side" = "tabs") {
  const page = structuredClone(fixture("page.tabs")) as Page;
  if (layout === "side") delete page.cluster!.layout;
  Object.assign(page.cluster!.sections[0]!.items[1]!, badge);
  Object.assign(page.navigation.flatMap((group) => group.items).find((item) => item.page === "cai-dat")!, badge);
  renderPanel("/admin/categories", [({ url }) => (url.pathname === "/admin/_schema" ? json(page) : undefined)]);
}

const menuItem = async () =>
  within(await screen.findByRole("navigation", { name: "Menu chính" })).findByRole("link", { name: /Cài đặt/ });

describe("counts of the menu and of clusters", () => {
  it.each(TONE)("badge_color %s draws the count in the %s tone of the design system", async (color, tone) => {
    open({ badge: 3, badge_color: color });
    const item = await menuItem();
    const tab = await screen.findByRole("tab", { name: /Nhân viên/ });
    for (const link of [item, tab]) {
      expect(link.className).toContain(`[&_.tabular-nums]:bg-${tone}-bg`);
      expect(link.className).toContain(`[&_.tabular-nums]:text-${tone}`);
      // The class reaches the pill only while the design system draws it with tabular-nums.
      expect(link.querySelectorAll(".tabular-nums")).toHaveLength(1);
      expect(link.querySelector(".tabular-nums")!.textContent).toBe("3");
    }
    // The open item has a solid fill: the pill is the panel colour, so the tone stays readable.
    expect(item.getAttribute("aria-current")).toBe("page");
    expect(item.className).toContain("aria-[current=page]:[&_.tabular-nums]:bg-panel");
    expect(screen.getByRole("tab", { name: "Danh mục" }).className).not.toContain("tabular-nums");
  });

  it("colours the cluster column too", async () => {
    open({ badge: 3, badge_color: "danger" }, "side");
    const entry = within(await screen.findByRole("navigation", { name: "Cài đặt" })).getByRole("link", { name: /Nhân viên/ });
    expect(entry.className).toContain("[&_.tabular-nums]:bg-bad-bg");
    expect(entry.querySelector(".tabular-nums")!.textContent).toBe("3");
  });

  it("without badge_color the design system's own pill stays", async () => {
    open({ badge: 3 });
    expect((await menuItem()).className).not.toContain("tabular-nums");
    expect((await screen.findByRole("tab", { name: /Nhân viên/ })).className).not.toContain("tabular-nums");
  });

  it.each(["tabs", "side"] as const)("shows 99+ above 99 (%s)", async (layout) => {
    open({ badge: 100 }, layout);
    expect((await menuItem()).textContent).toBe("Cài đặt99+");
    const entry =
      layout === "tabs"
        ? await screen.findByRole("tab", { name: /Nhân viên/ })
        : within(await screen.findByRole("navigation", { name: "Cài đặt" })).getByRole("link", { name: /Nhân viên/ });
    expect(entry.textContent).toContain("99+");
  });

  it("keeps 99, 0 and no count, and ignores a colour of a newer server", () => {
    expect([badgeText(99), badgeText(0), badgeText(undefined)]).toEqual([99, 0, undefined]);
    const item = { label: "Đơn", page: "orders", badge: 1, badge_color: "constructor" } as unknown as NavItem;
    expect(badgeTones([item], (page) => page).size).toBe(0);
  });
});
