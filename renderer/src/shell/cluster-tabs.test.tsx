// Clusters drawn as tabs (`ClusterNav.layout = "tabs"`, schema/v1 1.21).
import { createRequire } from "node:module";
import { resolve } from "node:path";
import { act, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useEffect, useState } from "react";
import { describe, expect, it, vi } from "vitest";
import type { Page, Rows } from "../schema";
import { fixture, json, renderPanel, type Route } from "../test-utils/render-panel";
import { TabRowActions } from "./tab-row-actions";

const req = createRequire(resolve(process.cwd(), "package.json"));
const axe = createRequire(req.resolve("@axe-core/playwright"))("axe-core") as {
  run(root: Element, options: object): Promise<{ violations: Array<{ id: string }> }>;
};

const rows: Rows = {
  current_page: 1,
  data: [{ _key: "1", _can: { view: false, update: true, delete: true }, name: "Bánh kem", slug: "banh-kem" }],
  from: 1,
  to: 1,
  last_page: 1,
  per_page: 25,
  total: 1,
};

const tabsPage = () => structuredClone(fixture("page.tabs")) as Page;

function staffPage(): Page {
  const page = tabsPage();
  page.page = { ...page.page, title: "Nhân viên", resource: { slug: "staff", label: "Nhân viên", singular_label: "nhân viên" } };
  return page;
}

function clusterRoot(): Page {
  const page = tabsPage();
  delete page.table;
  page.page = { kind: "cluster", title: "Cài đặt", can: { create: false, update: false, delete: false } };
  return page;
}

function categoryEdit(): Page {
  const page = tabsPage();
  delete page.table;
  page.page = { ...page.page, kind: "edit", title: "Bánh kem", record_key: "1" };
  page.form = { sections: [{ fields: [{ type: "text", name: "name", label: "Tên" }] }] };
  return page;
}

function routes(change: (page: Page) => Page = (page) => page): Route[] {
  const pages: Record<string, () => Page> = {
    "cai-dat": clusterRoot,
    categories: tabsPage,
    staff: staffPage,
    "categories/1/edit": categoryEdit,
  };
  return [
    ({ url }) => {
      if (url.pathname === "/admin/_schema") {
        const make = pages[url.searchParams.get("page") ?? ""];
        return make && json(change(make()));
      }
      if (url.pathname.startsWith("/admin/_rows/")) return json(rows);
      if (url.pathname === "/admin/_records/categories/1") {
        return json({ key: "1", data: { name: "Bánh kem" }, can: { view: false, update: true, delete: true } });
      }
      return undefined;
    },
  ];
}

const tablist = () => screen.findByRole("tablist", { name: "Cài đặt" });
const menuItem = () =>
  within(screen.getByRole("navigation", { name: "Menu chính" })).getByRole("link", { name: "Cài đặt" });

async function problems(root: Element): Promise<string[]> {
  const { violations } = await axe.run(root, {
    runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"] },
    rules: { "color-contrast": { enabled: false } },
  });
  return violations.map((violation) => violation.id);
}

describe("cluster tabs", () => {
  it("draws the tabs in declared order above the page, the open one selected, and lights the menu item", async () => {
    renderPanel("/admin/categories", routes());
    const tabs = within(await tablist()).getAllByRole("tab");
    // The count of the open tab comes with its rows.
    await waitFor(() => expect(tabs[0]!.textContent).toBe("Danh mục 1"));
    expect(tabs.map((tab) => [tab.textContent, tab.getAttribute("href"), tab.getAttribute("aria-selected")])).toEqual([
      ["Danh mục 1", "/admin/categories", "true"],
      ["Nhân viên", "/admin/staff", "false"],
    ]);
    const title = await screen.findByRole("heading", { level: 1, name: "Danh mục" });
    expect(tabs[0]!.compareDocumentPosition(title) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(menuItem().getAttribute("aria-current")).toBe("page");
    // No side column, no breadcrumb repeating the tab.
    expect(screen.queryByRole("navigation", { name: "Cài đặt" })).toBeNull();
    expect(screen.queryByRole("navigation", { name: "Vị trí trang" })).toBeNull();
    expect(screen.getByRole("tabpanel", { name: /^Danh mục/ }).contains(title)).toBe(true);
  });

  it("switches tabs without a page load, keeping the row and its focus while the next page loads", async () => {
    const user = userEvent.setup();
    const { router } = renderPanel("/admin/categories", routes());
    const row = await tablist();
    act(() => within(row).getByRole("tab", { name: /^Danh mục/ }).focus());
    await user.keyboard("{ArrowRight}");
    expect(router.current()).toBe("/admin/categories");
    await user.keyboard("{Enter}");
    expect(router.current()).toBe("/admin/staff");
    await screen.findByRole("heading", { level: 1, name: "Nhân viên" });
    expect(await tablist()).toBe(row);
    const staff = within(row).getByRole("tab", { name: /^Nhân viên/ });
    expect(staff.getAttribute("aria-selected")).toBe("true");
    expect(document.activeElement).toBe(staff);
    expect(menuItem().getAttribute("aria-current")).toBe("page");
  });

  it("opens the first tab from the menu item", async () => {
    const { router } = renderPanel("/admin/cai-dat", routes());
    await screen.findByRole("heading", { level: 1, name: "Danh mục" });
    expect(router.current()).toBe("/admin/categories");
  });

  it("leaves the row out on the pages of one record, whose trail leads back to the list", async () => {
    const user = userEvent.setup();
    renderPanel("/admin/categories/1/edit", routes());
    await screen.findByRole("textbox", { name: "Tên" });
    expect(screen.queryByRole("tablist", { name: "Cài đặt" })).toBeNull();
    expect(menuItem().getAttribute("aria-current")).toBe("page");
    const trail = within(screen.getByRole("navigation", { name: "Vị trí trang" }));
    await user.click(trail.getByRole("link", { name: "Danh mục" }));
    expect(within(await tablist()).getByRole("tab", { name: /Danh mục/ }).getAttribute("aria-selected")).toBe("true");
  });

  it("shows the badge of each tab", async () => {
    renderPanel(
      "/admin/categories",
      routes((page) => {
        page.cluster!.sections[0]!.items[1]!.badge = 7;
        return page;
      }),
    );
    expect(within(await tablist()).getByRole("tab", { name: /Nhân viên/ }).textContent).toBe("Nhân viên 7");
  });

  it("draws no row for a single tab, and the menu item stays lit", async () => {
    renderPanel(
      "/admin/categories",
      routes((page) => {
        page.cluster!.sections[0]!.items.splice(1);
        return page;
      }),
    );
    await screen.findByRole("heading", { level: 1, name: "Danh mục" });
    expect(screen.queryByRole("tablist", { name: "Cài đặt" })).toBeNull();
    expect(menuItem().getAttribute("aria-current")).toBe("page");
  });

  describe("of a page that fills the frame", () => {
    let mounts = 0;
    function Inbox() {
      const [picked, pick] = useState(0);
      useEffect(() => {
        mounts += 1;
      }, []);
      return (
        <>
          <p>Khối, đã bấm {picked}</p>
          <TabRowActions>
            <button type="button" onClick={() => pick((n) => n + 1)}>
              Soạn tin
            </button>
          </TabRowActions>
        </>
      );
    }
    const blocks = { "support.inbox": Inbox, "support.plain": () => <p>Khối trơn</p> };
    type Items = NonNullable<Page["cluster"]>["sections"][0]["items"];
    const items: Items = [
      { label: "Hộp thư", page: "inbox" },
      { label: "Kho", page: "stock" },
      { label: "Danh mục", page: "categories" },
      { label: "Ca làm", page: "shift" },
    ];
    /** Two full pages, with and without buttons, a list, and an ordinary page with the same block. */
    const answer = (page: string, cluster = items): Page | undefined => {
      const group: Page["cluster"] = { ...tabsPage().cluster!, sections: [{ items: cluster }] };
      if (page === "categories") return { ...tabsPage(), cluster: group };
      if (!["inbox", "stock", "shift"].includes(page)) return undefined;
      const full = structuredClone(fixture("page.app")) as Page;
      full.cluster = group;
      full.page.title = page;
      if (page === "shift") delete full.page.layout;
      full.blocks = [{ type: "app", id: page, component: page === "stock" ? "support.plain" : "support.inbox", props: {} }];
      return full;
    };
    const open = (path: string, cluster = items) =>
      renderPanel(
        path,
        [
          ({ url }) => {
            const page = url.pathname === "/admin/_schema" ? answer(url.searchParams.get("page") ?? "", cluster) : undefined;
            return page && json(page);
          },
          ...routes(),
        ],
        undefined,
        { blocks },
      );
    const rowOf = (list: HTMLElement) => list.parentElement!.parentElement!;

    it("is a toolbar from edge to edge, with the buttons of the page after the tabs", async () => {
      const user = userEvent.setup();
      const { container } = open("/admin/inbox");
      const button = await screen.findByRole("button", { name: "Soạn tin" });
      const list = await tablist();
      const panel = screen.getByRole("tabpanel", { name: "Hộp thư" });
      expect(panel.className).toBe("relative min-h-0 flex-1");
      expect(panel.parentElement!.className).toContain("absolute inset-0 top-px left-px flex flex-col");
      for (const name of ["h-14", "bg-panel", "border-b", "mb-0"]) expect(rowOf(list).classList).toContain(name);
      expect(rowOf(list).contains(button)).toBe(true);
      expect(list.contains(button)).toBe(false);
      expect(panel.contains(button)).toBe(false);

      // One Tab from the open tab, and the button still belongs to the block.
      act(() => within(list).getByRole("tab", { name: "Hộp thư" }).focus());
      await user.tab();
      expect(document.activeElement).toBe(button);
      await user.keyboard("{Enter}");
      expect(screen.getByText("Khối, đã bấm 1")).toBeTruthy();
      expect(await problems(container)).toEqual([]);
    });

    it("hides the end of the row when the page has no buttons there", async () => {
      open("/admin/stock");
      await screen.findByText("Khối trơn");
      const end = rowOf(await tablist()).querySelector("[data-tab-row-actions]")!;
      expect(end.childElementCount).toBe(0);
      expect(rowOf(await tablist()).className).toContain("[&>:has(>[data-tab-row-actions]:empty)]:hidden");
    });

    it("changes tabs without mounting a block twice, and the buttons leave with their page", async () => {
      const user = userEvent.setup();
      mounts = 0;
      open("/admin/inbox");
      const button = await screen.findByRole("button", { name: "Soạn tin" });
      const list = await tablist();
      expect(mounts).toBe(1);
      await user.click(within(list).getByRole("tab", { name: "Kho" }));
      expect(button.isConnected).toBe(false);
      // Until the next page is there the row keeps its looks, and what stands in for the page has its padding.
      expect(rowOf(list).classList).toContain("h-14");
      await screen.findByText("Khối trơn");
      expect(await tablist()).toBe(list);
      expect(screen.queryByRole("button", { name: "Soạn tin" })).toBeNull();

      await user.click(within(list).getByRole("tab", { name: "Hộp thư" }));
      await screen.findByRole("button", { name: "Soạn tin" });
      expect(mounts).toBe(2);
    });

    it("keeps the white bar above ordinary pages, with their buttons too", async () => {
      const user = userEvent.setup();
      open("/admin/inbox");
      await screen.findByRole("button", { name: "Soạn tin" });
      const list = await tablist();
      await user.click(within(list).getByRole("tab", { name: "Danh mục" }));
      await screen.findByText("Bánh kem");
      expect(await tablist()).toBe(list);
      expect(rowOf(list).classList).not.toContain("h-14");
      expect(list.parentElement!.classList).toContain("shadow-card");

      await user.click(within(list).getByRole("tab", { name: "Ca làm" }));
      const button = await screen.findByRole("button", { name: "Soạn tin" });
      expect(rowOf(list).classList).not.toContain("h-14");
      expect(rowOf(list).contains(button)).toBe(true);
    });

    it("is the same bar above every page of the group with `flush_tabs`, record pages too", async () => {
      const user = userEvent.setup();
      mounts = 0;
      const flush = (page: Page): Page => ({ ...page, panel: { ...page.panel, flush_tabs: true } });
      const { container } = renderPanel(
        "/admin/inbox",
        [
          ({ url }) => {
            const page = url.pathname === "/admin/_schema" ? answer(url.searchParams.get("page") ?? "") : undefined;
            return page && json(flush(page));
          },
          ...routes((page) => flush({ ...page, cluster: { ...page.cluster!, sections: [{ items }] } })),
        ],
        undefined,
        { blocks },
      );
      await screen.findByRole("button", { name: "Soạn tin" });
      const list = await tablist();
      const looks = rowOf(list).className;
      expect(looks).toContain("h-14");
      const same = async (scrolls: boolean) => {
        expect(await tablist()).toBe(list);
        expect(rowOf(list).className).toBe(looks);
        expect(screen.getByRole("tabpanel").className.includes("overflow-y-auto")).toBe(scrolls);
      };
      await same(false);
      await user.click(within(list).getByRole("tab", { name: "Danh mục" }));
      await same(true);
      await screen.findByText("Bánh kem");
      await same(true);
      screen.getByRole("tabpanel").scrollTop = 300;
      await user.click(within(list).getByRole("tab", { name: "Ca làm" }));
      await screen.findByRole("button", { name: "Soạn tin" });
      await same(true);
      expect(screen.getByRole("tabpanel").scrollTop).toBe(0);
      expect(mounts).toBe(2);
      expect(await problems(container)).toEqual([]);
    });

    it("keeps the bar on the pages of one record with `flush_tabs`", async () => {
      renderPanel("/admin/categories/1/edit", routes((page) => ({ ...page, panel: { ...page.panel, flush_tabs: true } })));
      await screen.findByRole("textbox", { name: "Tên" });
      expect(within(await tablist()).getByRole("tab", { name: /^Danh mục/ }).getAttribute("aria-selected")).toBe("true");
      expect(rowOf(await tablist()).classList).toContain("h-14");
    });

    it("draws the buttons in place when the page has no row of tabs", async () => {
      open("/admin/inbox", [items[0]]);
      const button = await screen.findByRole("button", { name: "Soạn tin" });
      expect(screen.queryByRole("tablist", { name: "Cài đặt" })).toBeNull();
      expect(button.previousElementSibling?.textContent).toBe("Khối, đã bấm 0");
    });
  });

  it("leaves the title to the tab: a hidden h1, the count beside the open tab, buttons on the search row", async () => {
    const user = userEvent.setup();
    const { router } = renderPanel(
      "/admin/categories",
      routes((page) => {
        if (page.table) {
          page.table.csv_export = { max_rows: 5000 };
          page.page.can.create = true;
        }
        return page;
      }),
    );
    const title = await screen.findByRole("heading", { level: 1, name: "Danh mục" });
    expect(title.className).toBe("sr-only");
    const row = await tablist();
    await waitFor(() => expect(within(row).getByRole("tab", { name: /Danh mục/ }).textContent).toBe("Danh mục 1"));
    expect(within(row).getByRole("tab", { name: /Danh mục/ }).className).toContain("text-off");
    const toolbar = screen.getByRole("group", { name: /^Bộ lọc/ });
    expect(within(toolbar).getByRole("button", { name: "Xuất CSV" })).toBeTruthy();
    expect(within(toolbar).getByRole("button", { name: /^Tạo / })).toBeTruthy();
    // The count belongs to the open tab only.
    await user.click(within(row).getByRole("tab", { name: "Nhân viên" }));
    expect(router.current()).toBe("/admin/staff");
    await waitFor(() => expect(within(row).getByRole("tab", { name: /Nhân viên/ }).textContent).toBe("Nhân viên 1"));
    expect(within(row).getByRole("tab", { name: "Danh mục" }).textContent).toBe("Danh mục");
  });

  const openToolbar = () => {
    return renderPanel(
      "/admin/categories",
      [
        ({ url }) =>
          url.pathname === "/admin/_tab-counts/categories" ? json({ counts: { all: 7, empty: 0 } }) : undefined,
        ...routes((page) => {
          if (!page.table) return page;
          page.table.csv_export = { max_rows: 5000 };
          page.table.csv_import = { max_rows: 500, max_kb: 100, columns: [{ name: "name", label: "Tên" }] };
          page.table.tabs = [
            { slug: "all", label: "Tất cả", badge: true },
            { slug: "empty", label: "Trống", badge: true },
          ];
          page.table.filters = [
            { type: "ternary", name: "active", label: "Đang dùng" },
            { type: "date_range", name: "day", label: "Ngày tạo", presets: true },
          ];
          return page;
        }),
      ],
    );
  };

  it("puts search, preset pills, one filter button, and round buttons on one row", async () => {
    const user = userEvent.setup();
    const { router, container } = openToolbar();
    const pills = await screen.findByRole("group", { name: "Lối tắt" });
    await waitFor(() =>
      expect(within(pills).getAllByRole("button").map((pill) => pill.textContent)).toEqual(["Tất cả7", "Trống"]),
    );
    expect(screen.queryByRole("tablist", { name: "Lối tắt" })).toBeNull();
    const toolbar = screen.getByRole("group", { name: /^Bộ lọc/ });
    expect(within(toolbar).queryByRole("combobox")).toBeNull();
    expect(within(toolbar).queryByRole("button", { name: "Xuất CSV" })).toBeNull();
    expect(within(toolbar).getByRole("button", { name: "Thêm" })).toBeTruthy();

    await user.click(within(pills).getByRole("button", { name: /Trống/ }));
    expect(new URLSearchParams(router.current().split("?")[1]).get("tab")).toBe("empty");
    expect(await problems(container)).toEqual([]);
  });

  it("moves the pills to a row of their own, after the buttons, when one row is too short", async () => {
    const user = userEvent.setup();
    // Every pill and button is 100 px wide; the row is as wide as `room`.
    let room = 2000;
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
      const strip = this.parentElement?.getAttribute("aria-label") === "Lối tắt" ? this.parentElement : null;
      const left = strip ? [...strip.children].indexOf(this) * 100 : 0;
      return new DOMRect(left, 0, this.querySelector(":scope > [data-part]") ? room : 100, 40);
    });
    openToolbar();
    const toolbar = await screen.findByRole("group", { name: /^Bộ lọc/ });
    const names = () => within(toolbar).getAllByRole("button").map((button) => button.textContent || button.ariaLabel);
    await waitFor(() => expect(names().slice(0, 3)).toEqual(["Tất cả7", "Trống", "Bộ lọc"]));

    room = 500;
    const pill = within(toolbar).getByRole("button", { name: "Trống" });
    await user.click(pill);
    await waitFor(() => expect(names()[0]).toBe("Bộ lọc"));
    expect(names().slice(-2)).toEqual(["Tất cả7", "Trống"]);
    // Moved, not drawn anew.
    expect(within(toolbar).getByRole("button", { name: "Trống" })).toBe(pill);

    room = 2000;
    await user.click(within(toolbar).getByRole("button", { name: /Tất cả/ }));
    await waitFor(() => expect(names()[0]).toBe("Tất cả7"));
    vi.restoreAllMocks();
  });

  it("keeps the filter panel open while the calendar of a date range is used", async () => {
    const user = userEvent.setup();
    openToolbar();
    const toolbar = await screen.findByRole("group", { name: /^Bộ lọc/ });
    // The calendar opens outside the panel.
    await user.click(within(toolbar).getByRole("button", { name: /^Bộ lọc/ }));
    const panel = await screen.findByRole("dialog", { name: "Bộ lọc" });
    expect(within(panel).getAllByRole("combobox")).toHaveLength(2);
    await user.click(within(panel).getByRole("button", { name: /lịch|ngày/i }));
    await waitFor(() => expect(screen.getAllByRole("dialog")).toHaveLength(2));
    const calendar = screen.getAllByRole("dialog").find((dialog) => dialog !== panel)!;
    await user.click(calendar);
    expect(panel.isConnected).toBe(true);
    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.getAllByRole("dialog")).toEqual([panel]));
  }, 60_000);

  it("shows no pill for a tab with nothing to count", async () => {
    renderPanel(
      "/admin/categories",
      routes((page) => {
        page.cluster!.sections[0]!.items[1]!.badge = 0;
        return page;
      }),
    );
    expect(within(await tablist()).getByRole("tab", { name: /Nhân viên/ }).textContent).toBe("Nhân viên");
  });

  it("keeps the record name as the title of its page inside the group", async () => {
    renderPanel("/admin/categories/1/edit", routes());
    expect((await screen.findByRole("heading", { level: 1, name: /Bánh kem/ })).className).not.toContain("sr-only");
  });

  it("passes axe", async () => {
    const { container } = renderPanel("/admin/categories", routes());
    await screen.findByText("Bánh kem");
    expect(await problems(container)).toEqual([]);
  });
});
