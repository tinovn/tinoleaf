// Tests for schema v1.10 link actions (`CustomAction.link`): header link buttons on ViewPage & FormPage,
// row link items in ListPage & RelationTable (including 390px mobile cards), URL safety checks, `new_tab`
// attributes + sr-only label + ExternalLink icon, SPA router & row-click bypass, and menu keyboard navigation.
import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { InfolistRecord, Page, RecordData, Rows } from "../schema";
import { fixture, json, renderPanel } from "../test-utils/render-panel";

const UNSAFE_URLS = ["javascript:alert(1)", "//x", "/a b", "/\\evil", "https://evil.test/x", ""];

afterEach(() => {
  window.localStorage.clear();
  document.documentElement.lang = "";
});

describe("header link actions (FormPage and ViewPage)", () => {
  it("renders a native <a> button on FormPage edit header, bypasses SPA router and never posts _action", async () => {
    const user = userEvent.setup();
    const editPage = fixture("page.shop-products-edit-link-action") as Page;
    const record = fixture("record.shop-product") as RecordData;

    const view = renderPanel("/admin/products/1/edit", [
      (r) => {
        if (r.url.pathname === "/admin/_schema") return json(editPage);
        if (r.method === "GET" && r.url.pathname === "/admin/_records/products/1") return json(record);
        return undefined;
      },
    ]);

    const link = await screen.findByRole("link", { name: "Xem danh mục" });
    expect(link.tagName).toBe("A");
    expect(link.getAttribute("href")).toBe("/admin/categories/1/edit");
    expect(link.getAttribute("target")).toBeNull();

    const navigateSpy = vi.spyOn(view.router, "navigate");
    let seenDefaultPrevented: boolean | null = null;
    const guardJsdomNav = (e: MouseEvent) => {
      seenDefaultPrevented = e.defaultPrevented;
      e.preventDefault();
    };
    window.addEventListener("click", guardJsdomNav);
    try {
      await user.click(link);
    } finally {
      window.removeEventListener("click", guardJsdomNav);
    }

    expect(seenDefaultPrevented).toBe(false);
    expect(navigateSpy).not.toHaveBeenCalled();
    expect(view.requests.some((r) => r.url.pathname.includes("/_action/"))).toBe(false);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("renders a header link action with new_tab on ViewPage (vi and en sr-only text + ExternalLink icon)", async () => {
    const baseView = fixture("page.shop-order-view") as Page;
    const infolistRecord = fixture("infolist-record.shop-order") as InfolistRecord;
    const viewWithLink: Page = {
      ...baseView,
      actions: [
        {
          type: "custom",
          name: "open-customer",
          label: "Xem khách hàng",
          icon: "user",
          link: true,
          url: "/admin/customers/1",
          new_tab: true,
        },
      ],
    };

    const viView = renderPanel("/admin/orders/1", [
      (r) => {
        if (r.url.pathname === "/admin/_schema") return json(viewWithLink);
        if (r.method === "GET" && r.url.pathname === "/admin/_infolist/orders/1") return json(infolistRecord);
        return undefined;
      },
    ]);

    const viLink = await screen.findByRole("link", { name: "Xem khách hàng (mở trong thẻ mới)" });
    expect(viLink.getAttribute("href")).toBe("/admin/customers/1");
    expect(viLink.getAttribute("target")).toBe("_blank");
    expect(viLink.getAttribute("rel")).toBe("noopener noreferrer");
    const srOnly = viLink.querySelector(".sr-only");
    expect(srOnly?.textContent?.trim()).toBe("(mở trong thẻ mới)");
    const svgs = viLink.querySelectorAll("svg");
    expect(svgs.length).toBeGreaterThanOrEqual(2);
    for (const svg of svgs) {
      expect(svg.getAttribute("aria-hidden")).toBe("true");
    }
    viView.unmount();

    // English locale announces "(opens in a new tab)".
    window.localStorage.setItem("tinoleaf.locale", "en");
    const enView = renderPanel("/admin/orders/1", [
      (r) => {
        if (r.url.pathname === "/admin/_schema") return json(viewWithLink);
        if (r.method === "GET" && r.url.pathname === "/admin/_infolist/orders/1") return json(infolistRecord);
        return undefined;
      },
    ]);
    const enLink = await screen.findByRole("link", { name: "Xem khách hàng (opens in a new tab)" });
    expect(enLink.getAttribute("target")).toBe("_blank");
    expect(enLink.getAttribute("rel")).toBe("noopener noreferrer");
    enView.unmount();
  });

  it.each(UNSAFE_URLS)("hides header link action when url is unsafe: %j", async (badUrl) => {
    const editPage = fixture("page.shop-products-edit-link-action") as Page;
    const record = fixture("record.shop-product") as RecordData;
    const badPage: Page = {
      ...editPage,
      actions: [{ ...editPage.actions![0]!, url: badUrl }],
    };

    renderPanel("/admin/products/1/edit", [
      (r) => {
        if (r.url.pathname === "/admin/_schema") return json(badPage);
        if (r.method === "GET" && r.url.pathname === "/admin/_records/products/1") return json(record);
        return undefined;
      },
    ]);

    await screen.findByRole("button", { name: "Lưu" });
    expect(screen.queryByRole("link", { name: /Xem danh mục/ })).toBeNull();
  });
});

describe("row link actions (table, 390 cards, relation table, keyboard menu)", () => {
  it("shows row link only when _can.actions[name] is true AND _action_urls[name] is valid, bypasses router and row click", async () => {
    const user = userEvent.setup();
    const ordersPage = fixture("page.shop-orders-row-link-action") as Page;
    const orderRows = fixture("rows.shop-orders-action-urls") as Rows;

    // Add a 3rd row where _can.actions is true but _action_urls is missing, and a 4th where _can is false with a URL.
    const extendedRows: Rows = {
      ...orderRows,
      total: 4,
      to: 4,
      data: [
        ...orderRows.data,
        {
          _key: "3",
          _can: { view: true, update: false, delete: false, actions: { "view-customer": true } },
          code: "10480",
          "customer.name": "Thiếu URL",
          status: "new",
          total: 100000,
        },
        {
          _key: "4",
          _can: { view: true, update: false, delete: false, actions: { "view-customer": false } },
          _action_urls: { "view-customer": "/admin/customers/4" },
          code: "10479",
          "customer.name": "Cấm quyền",
          status: "done",
          total: 200000,
        },
      ],
    };

    const view = renderPanel("/admin/orders", [
      (r) => {
        if (r.url.pathname === "/admin/_schema") return json(ordersPage);
        if (r.method === "GET" && r.url.pathname === "/admin/_rows/orders") return json(extendedRows);
        return undefined;
      },
    ]);

    // Row 1: _can.actions["view-customer"] = true + valid URL -> visible with target="_blank".
    const row1MenuBtn = await screen.findByRole("button", { name: "Thao tác cho 10482" });
    // DataTable uses mobile="cards": row <tr> carries max-md card classes alongside the same RowActions menu.
    expect(row1MenuBtn.closest("tr")?.className).toContain("max-md:grid");

    await user.click(row1MenuBtn);
    const linkItem = screen.getByRole("menuitem", { name: "Xem khách hàng (mở trong thẻ mới)" });
    expect(linkItem.tagName).toBe("A");
    expect(linkItem.getAttribute("href")).toBe("/admin/customers/1");
    expect(linkItem.getAttribute("target")).toBe("_blank");
    expect(linkItem.getAttribute("rel")).toBe("noopener noreferrer");
    expect(linkItem.querySelector(".sr-only")?.textContent?.trim()).toBe("(mở trong thẻ mới)");
    const svgs = linkItem.querySelectorAll("svg");
    expect(svgs.length).toBeGreaterThanOrEqual(2);
    for (const svg of svgs) {
      expect(svg.getAttribute("aria-hidden")).toBe("true");
    }

    const navigateSpy = vi.spyOn(view.router, "navigate");
    let seenDefaultPrevented: boolean | null = null;
    const guardJsdomNav = (e: MouseEvent) => {
      seenDefaultPrevented = e.defaultPrevented;
      e.preventDefault();
    };
    window.addEventListener("click", guardJsdomNav);
    try {
      await user.click(linkItem);
    } finally {
      window.removeEventListener("click", guardJsdomNav);
    }

    expect(seenDefaultPrevented).toBe(false);
    expect(navigateSpy).not.toHaveBeenCalled();
    expect(view.requests.some((r) => r.url.pathname.includes("/_action/"))).toBe(false);

    // Row 2: _can.actions false, no URL -> hidden.
    await user.click(screen.getByRole("button", { name: "Thao tác cho 10481" }));
    expect(screen.queryByRole("menuitem", { name: /Xem khách hàng/ })).toBeNull();
    await user.keyboard("{Escape}");

    // Row 3: _can.actions true, missing _action_urls -> hidden.
    await user.click(screen.getByRole("button", { name: "Thao tác cho 10480" }));
    expect(screen.queryByRole("menuitem", { name: /Xem khách hàng/ })).toBeNull();
    await user.keyboard("{Escape}");

    // Row 4: _can.actions false, _action_urls present -> hidden.
    await user.click(screen.getByRole("button", { name: "Thao tác cho 10479" }));
    expect(screen.queryByRole("menuitem", { name: /Xem khách hàng/ })).toBeNull();
    await user.keyboard("{Escape}");
  });

  it("renders same-tab row link actions without target, rel, ExternalLink, or new-tab sr-only text", async () => {
    const user = userEvent.setup();
    const ordersPage = fixture("page.shop-orders-row-link-action") as Page;
    const sameTabPage: Page = {
      ...ordersPage,
      table: {
        ...ordersPage.table!,
        actions: [
          {
            type: "custom",
            name: "view-customer",
            label: "Xem khách hàng",
            icon: "user",
            link: true,
          },
        ],
      },
    };
    const orderRows = fixture("rows.shop-orders-action-urls") as Rows;

    renderPanel("/admin/orders", [
      (r) => {
        if (r.url.pathname === "/admin/_schema") return json(sameTabPage);
        if (r.method === "GET" && r.url.pathname === "/admin/_rows/orders") return json(orderRows);
        return undefined;
      },
    ]);

    await user.click(await screen.findByRole("button", { name: "Thao tác cho 10482" }));
    const linkItem = screen.getByRole("menuitem", { name: "Xem khách hàng" });
    expect(linkItem.tagName).toBe("A");
    expect(linkItem.getAttribute("href")).toBe("/admin/customers/1");
    expect(linkItem.getAttribute("target")).toBeNull();
    expect(linkItem.getAttribute("rel")).toBeNull();
    expect(linkItem.querySelector(".sr-only")).toBeNull();
  });

  it.each(UNSAFE_URLS)("hides row link action when _action_urls has unsafe URL %j", async (badUrl) => {
    const user = userEvent.setup();
    const ordersPage = fixture("page.shop-orders-row-link-action") as Page;
    const orderRows = fixture("rows.shop-orders-action-urls") as Rows;
    const badRows: Rows = {
      ...orderRows,
      data: [
        {
          ...orderRows.data[0]!,
          _action_urls: { "view-customer": badUrl },
        },
      ],
    };

    renderPanel("/admin/orders", [
      (r) => {
        if (r.url.pathname === "/admin/_schema") return json(ordersPage);
        if (r.method === "GET" && r.url.pathname === "/admin/_rows/orders") return json(badRows);
        return undefined;
      },
    ]);

    await user.click(await screen.findByRole("button", { name: "Thao tác cho 10482" }));
    expect(screen.queryByRole("menuitem", { name: /Xem khách hàng/ })).toBeNull();
  });

  it("supports full keyboard navigation onto and away from a link menuitem in the row dropdown", async () => {
    const user = userEvent.setup();
    const ordersPage = fixture("page.shop-orders-row-link-action") as Page;
    const orderRows = fixture("rows.shop-orders-action-urls") as Rows;

    renderPanel("/admin/orders", [
      (r) => {
        if (r.url.pathname === "/admin/_schema") return json(ordersPage);
        if (r.method === "GET" && r.url.pathname === "/admin/_rows/orders") return json(orderRows);
        return undefined;
      },
    ]);

    const trigger = await screen.findByRole("button", { name: "Thao tác cho 10482" });
    trigger.focus();
    await user.keyboard("{ArrowDown}");

    const viewItem = screen.getByRole("menuitem", { name: "Xem" });
    const editItem = screen.getByRole("menuitem", { name: "Sửa" });
    const linkItem = screen.getByRole("menuitem", { name: "Xem khách hàng (mở trong thẻ mới)" });

    expect(document.activeElement).toBe(viewItem);
    await user.keyboard("{ArrowDown}");
    expect(document.activeElement).toBe(editItem);
    await user.keyboard("{ArrowDown}");
    expect(document.activeElement).toBe(linkItem);
    expect(linkItem.tagName).toBe("A");

    // Wrap around and jump with Home/End.
    await user.keyboard("{ArrowDown}");
    expect(document.activeElement).toBe(viewItem);
    await user.keyboard("{End}");
    expect(document.activeElement).toBe(linkItem);
    await user.keyboard("{Home}");
    expect(document.activeElement).toBe(viewItem);

    // Escape closes menu and returns focus to trigger.
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("menu")).toBeNull();
    expect(document.activeElement).toBe(trigger);
  });

  it("renders row link actions inside RelationTable menus", async () => {
    const user = userEvent.setup();
    const customerRelPage = fixture("page.shop-customer-relations") as Page;
    const baseRel = customerRelPage.relations![0]!;
    const relPageWithLink: Page = {
      ...customerRelPage,
      relations: [
        {
          ...baseRel,
          table: {
            ...baseRel.table,
            actions: [
              ...(baseRel.table.actions ?? []),
              {
                type: "custom",
                name: "open-order",
                label: "Mở chi tiết đơn",
                icon: "clipboard",
                link: true,
                new_tab: true,
              },
            ],
          },
        },
      ],
    };
    const relRows: Rows = {
      current_page: 1,
      from: 1,
      to: 1,
      last_page: 1,
      per_page: 10,
      total: 1,
      data: [
        {
          _key: "101",
          _can: { view: true, update: true, delete: false, actions: { "open-order": true } },
          _action_urls: { "open-order": "/admin/orders/101" },
          code: "DH-101",
          total: 450000,
          status: "paid",
          placed_at: "2026-12-14T02:30:00Z",
        },
      ],
    };

    renderPanel("/admin/customers/1/edit", [
      (r) => {
        if (r.url.pathname === "/admin/_schema") return json(relPageWithLink);
        if (r.method === "GET" && r.url.pathname === "/admin/_records/customers/1") {
          return json({ key: "1", can: { update: true, delete: false }, data: { name: "Lan Nguyễn" } });
        }
        if (r.method === "GET" && r.url.pathname === "/admin/_relations/customers/1/orders/_rows") {
          return json(relRows);
        }
        return undefined;
      },
    ]);

    const row = (await screen.findByText("DH-101")).closest("tr")!;
    await user.click(within(row).getByRole("button", { name: "Thao tác" }));
    const linkItem = screen.getByRole("menuitem", { name: "Mở chi tiết đơn (mở trong thẻ mới)" });
    expect(linkItem.tagName).toBe("A");
    expect(linkItem.getAttribute("href")).toBe("/admin/orders/101");
    expect(linkItem.getAttribute("target")).toBe("_blank");
    expect(linkItem.getAttribute("rel")).toBe("noopener noreferrer");
  });
});
