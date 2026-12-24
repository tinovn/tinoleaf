// Shortcuts bar ("Lối tắt": preset TableTab items + async _tab-counts + saved views A1, schema/v1 1.16) Vitest suite:
// - renders preset tabs and saved shortcuts on one PageTabs strip without blocking `_rows`, resolving async badge counts;
// - clicking a preset tab updates `?tab=pending`, resets `page` to `1`, and requests `_rows?tab=pending`;
// - clicking a saved shortcut restores `tab`, `q`, `filters`, `rules`, `sort`, and `?view=<id>`;
// - omits the "Chia sẻ cho cả nhóm" Switch completely when `saved_views.can_share === false`, and renders it when true;
// - creates (`POST`), updates/renames (`PATCH`), and deletes (`DELETE`) shortcuts;
// - passes axe WCAG 2.2 AA both on the list page and inside SaveShortcutDialog.
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { resolve } from "node:path";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it } from "vitest";
import { createApiClient } from "../../api/client";
import { createQueryClient, queryKeys } from "../../api/queries";
import { createSessionGuard } from "../../api/session-guard";
import { App } from "../../app";
import { createRouter } from "../../router";
import type {
  Boot,
  Page,
  Rows,
  SavedViewItem,
  SavedViewState,
  SavedViewsListResponse,
  TabCountsResponse,
} from "../../schema";

const req = createRequire(resolve(process.cwd(), "package.json"));
const axe = createRequire(req.resolve("@axe-core/playwright"))("axe-core") as {
  run(
    context: Document | Element,
    options?: { runOnly?: { type: "tag"; values: string[] }; rules?: Record<string, { enabled: boolean }> },
  ): Promise<{ violations: Array<{ id: string; help: string }> }>;
};
const WCAG_TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];

const dir = resolve(process.cwd(), "../schema/v1/fixtures");
const bootFixture = JSON.parse(readFileSync(`${dir}/boot.shop.json`, "utf8")) as Boot;
const ordersShortcutsFixture = JSON.parse(
  readFileSync(`${dir}/page.shop-orders-shortcuts.json`, "utf8"),
) as Page;
const savedViewsFixture = JSON.parse(
  readFileSync(`${dir}/saved-views-list.orders.json`, "utf8"),
) as SavedViewsListResponse;
const tabCountsFixture = JSON.parse(
  readFileSync(`${dir}/tab-counts.orders.json`, "utf8"),
) as TabCountsResponse;

const sampleRows: Rows = {
  current_page: 1,
  from: 1,
  to: 1,
  last_page: 1,
  per_page: 25,
  total: 1,
  data: [
    {
      _key: "10482",
      _can: { view: true, update: true, delete: true },
      code: "10482",
      "customer.name": "Lan Nguyễn",
      total: 515000,
      status: "new",
      placed_at: "2026-12-22T08:00:00Z",
    },
  ],
};

interface HarnessOptions {
  initialUrl?: string;
  canShare?: boolean;
  deferCounts?: boolean;
  initialViews?: SavedViewItem[];
}

function renderOrdersShortcuts(opts: HarnessOptions = {}) {
  window.history.replaceState(null, "", opts.initialUrl ?? "/admin/orders");
  const canShare = opts.canShare ?? true;
  const page: Page = {
    ...ordersShortcutsFixture,
    table: {
      ...ordersShortcutsFixture.table!,
      saved_views: { can_share: canShare },
    },
  };

  let storedViews: SavedViewItem[] = structuredClone(opts.initialViews ?? savedViewsFixture.items);
  let nextId = 100;
  let resolveDeferredCounts: ((counts: TabCountsResponse) => void) | null = null;
  const rowsCalls: URL[] = [];
  const apiCalls: Array<{ method: string; path: string; body?: unknown }> = [];

  const fetchImpl: typeof fetch = async (input, init) => {
    const url = new URL(String(input), "http://panel.test");
    const method = (init?.method ?? "GET").toUpperCase();
    const rawBody = typeof init?.body === "string" ? JSON.parse(init.body) : undefined;
    apiCalls.push({ method, path: url.pathname, body: rawBody });

    if (url.pathname === "/admin/_me") {
      return new Response(JSON.stringify({ id: "1", name: "Admin", email: "admin@shop.vn" }), { status: 200 });
    }
    if (url.pathname === "/admin/_schema") {
      return new Response(JSON.stringify(page), { status: 200 });
    }
    if (url.pathname === "/admin/_rows/orders") {
      rowsCalls.push(url);
      return new Response(JSON.stringify(sampleRows), { status: 200 });
    }
    if (url.pathname === "/admin/_tab-counts/orders") {
      if (opts.deferCounts) {
        const payload = await new Promise<TabCountsResponse>((res) => {
          resolveDeferredCounts = res;
        });
        return new Response(JSON.stringify(payload), { status: 200 });
      }
      return new Response(JSON.stringify(tabCountsFixture), { status: 200 });
    }
    if (url.pathname === "/admin/_views/orders" && method === "GET") {
      return new Response(JSON.stringify({ items: storedViews }), { status: 200 });
    }
    if (url.pathname === "/admin/_views/orders" && method === "POST") {
      const inputBody = rawBody as { name: string; is_shared: boolean; state: SavedViewState };
      const created: SavedViewItem = {
        id: String(nextId++),
        name: inputBody.name,
        is_shared: canShare ? Boolean(inputBody.is_shared) : false,
        can_manage: true,
        state: inputBody.state,
      };
      storedViews = [...storedViews, created];
      return new Response(JSON.stringify(created), { status: 201 });
    }
    const itemMatch = /^\/admin\/_views\/orders\/([^/]+)$/.exec(url.pathname);
    if (itemMatch) {
      const id = decodeURIComponent(itemMatch[1]!);
      const existing = storedViews.find((v) => v.id === id);
      if (!existing) {
        return new Response(JSON.stringify({ message: "Not found" }), { status: 404 });
      }
      if (method === "PATCH") {
        const patch = rawBody as { name?: string; is_shared?: boolean; state?: SavedViewState };
        const updated: SavedViewItem = {
          ...existing,
          name: patch.name ?? existing.name,
          is_shared: patch.is_shared ?? existing.is_shared,
          state: patch.state ?? existing.state,
        };
        storedViews = storedViews.map((v) => (v.id === id ? updated : v));
        return new Response(JSON.stringify(updated), { status: 200 });
      }
      if (method === "DELETE") {
        storedViews = storedViews.filter((v) => v.id !== id);
        return new Response(null, { status: 204 });
      }
    }
    return new Response(JSON.stringify({ message: "Not found" }), { status: 404 });
  };

  const router = createRouter();
  const queryClient = createQueryClient();
  queryClient.setQueryData(queryKeys.me(), { id: "1", name: "Admin", email: "admin@shop.vn" });
  const api = createApiClient({
    base: bootFixture.panel.path,
    guard: createSessionGuard({ reload: () => {}, toLogin: () => {} }),
    fetch: fetchImpl,
    cookie: () => "XSRF-TOKEN=test-token",
  });

  const view = render(<App boot={bootFixture} router={router} api={api} queryClient={queryClient} />);

  return {
    ...view,
    router,
    rowsCalls,
    apiCalls,
    resolveCounts: (payload: TabCountsResponse = tabCountsFixture) => resolveDeferredCounts?.(payload),
  };
}

describe("ShortcutsBar & SaveShortcutDialog", () => {
  beforeEach(() => {
    window.history.replaceState(null, "", "/admin/orders");
  });

  it("renders _rows without waiting for _tab-counts, reserves badge pills while loading, and fills counts on arrival", async () => {
    const { resolveCounts } = renderOrdersShortcuts({ deferCounts: true });

    // Rows render immediately while _tab-counts is still in flight.
    expect(await screen.findByText("Lan Nguyễn")).toBeTruthy();

    const tablist = screen.getByRole("tablist", { name: "Lối tắt" });
    const pendingTab = within(tablist).getByRole("tab", { name: /^Chờ xử lý/ });
    // Badge pill placeholder is already mounted before _tab-counts resolves (no layout jump).
    expect(pendingTab.querySelector("span.tabular-nums")).not.toBeNull();
    // Cancelled tab has no badge configured, so it never renders a badge pill.
    const cancelledTab = within(tablist).getByRole("tab", { name: "Đã huỷ" });
    expect(cancelledTab.querySelector("span.tabular-nums")).toBeNull();

    // No Halogen jargon anywhere on screen.
    expect(screen.queryByText(/Saved Views|Bookmarks/i)).toBeNull();

    resolveCounts();
    await waitFor(() => expect(within(tablist).getByRole("tab", { name: "Tất cả 148" })).toBeTruthy());
    expect(within(tablist).getByRole("tab", { name: "Chờ xử lý 19" })).toBeTruthy();
    expect(within(tablist).getByRole("tab", { name: "Đang giao 12" })).toBeTruthy();
    expect(within(tablist).getByRole("tab", { name: "Đơn lớn từ 500k" })).toBeTruthy();
  });

  it("switching preset tabs updates ?tab=pending, resets page to 1, and clicking a saved shortcut restores full state", async () => {
    const user = userEvent.setup();
    const { router, rowsCalls } = renderOrdersShortcuts({
      initialUrl: "/admin/orders?page=3",
      initialViews: [
        {
          id: "1",
          name: "Đơn lớn từ 500k",
          is_shared: true,
          can_manage: true,
          state: {
            tab: "pending",
            q: "Lan",
            filters: { status: "new" },
            rules: { match: "all", rules: [{ field: "total", op: "gte", value: 500000 }] },
            sort: "total",
            dir: "desc",
          },
        },
      ],
    });

    const tablist = await screen.findByRole("tablist", { name: "Lối tắt" });
    await waitFor(() => expect(within(tablist).getByRole("tab", { name: "Đơn lớn từ 500k" })).toBeTruthy());

    await user.click(within(tablist).getByRole("tab", { name: /^Chờ xử lý/ }));
    await waitFor(() => expect(router.current()).toBe("/admin/orders?tab=pending"));
    await waitFor(() => {
      const last = rowsCalls.at(-1)!;
      expect(last.searchParams.get("tab")).toBe("pending");
      expect(last.searchParams.get("page")).toBeNull();
    });

    // Clicking the saved shortcut restores tab, q, filters, rules, sort, dir, and view=1.
    await user.click(within(tablist).getByRole("tab", { name: "Đơn lớn từ 500k" }));
    await waitFor(() => {
      const current = new URL(router.current(), "http://panel.test");
      expect(current.searchParams.get("tab")).toBe("pending");
      expect(current.searchParams.get("q")).toBe("Lan");
      expect(current.searchParams.get("filter[status]")).toBe("new");
      expect(current.searchParams.get("sort")).toBe("total");
      expect(current.searchParams.get("dir")).toBe("desc");
      expect(current.searchParams.get("view")).toBe("1");
      expect(JSON.parse(current.searchParams.get("rules")!)).toEqual({
        match: "all",
        rules: [{ field: "total", op: "gte", value: 500000 }],
      });
    });
  });

  it("omits the team-share Switch completely when can_share is false", async () => {
    const user = userEvent.setup();
    renderOrdersShortcuts({
      initialUrl: "/admin/orders?filter%5Bstatus%5D=new",
      canShare: false,
    });

    const saveBtn = await screen.findByRole("button", { name: "+ Lưu lối tắt" });
    expect(saveBtn.className).toContain("bg-panel");
    expect(saveBtn.className).toContain("text-brand-ink!");
    await user.click(saveBtn);

    const dialog = screen.getByRole("dialog", { name: "Lưu lối tắt" });
    expect(within(dialog).getByLabelText("Tên lối tắt")).toBeTruthy();
    expect(within(dialog).queryByRole("switch")).toBeNull();
    expect(within(dialog).queryByText("Chia sẻ cho cả nhóm")).toBeNull();
  });

  it(
    "creates, updates, renames, and deletes a shortcut and passes axe WCAG 2.2 AA",
    async () => {
    const user = userEvent.setup();
    const { container, router, apiCalls } = renderOrdersShortcuts({
      initialUrl: "/admin/orders?tab=pending&filter%5Bstatus%5D=new",
      canShare: true,
    });

    await screen.findByRole("tab", { name: "Chờ xử lý 19" });
    const listAxe = await axe.run(container, { runOnly: { type: "tag", values: WCAG_TAGS } });
    expect(listAxe.violations).toEqual([]);

    // 1. Open "+ Lưu lối tắt", check axe on dialog, enable team share, and save.
    await user.click(screen.getByRole("button", { name: "+ Lưu lối tắt" }));
    const dialog = screen.getByRole("dialog", { name: "Lưu lối tắt" });
    const dialogAxe = await axe.run(document.body, { runOnly: { type: "tag", values: WCAG_TAGS } });
    expect(dialogAxe.violations).toEqual([]);

    await user.type(within(dialog).getByLabelText("Tên lối tắt"), "Đơn chờ duyệt sáng");
    await user.click(within(dialog).getByRole("switch", { name: "Chia sẻ cho cả nhóm" }));
    await user.click(within(dialog).getByRole("button", { name: "Lưu" }));

    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Lưu lối tắt" })).toBeNull());
    const tablist = screen.getByRole("tablist", { name: "Lối tắt" });
    const newTab = await within(tablist).findByRole("tab", { name: "Đơn chờ duyệt sáng" });
    expect(newTab.getAttribute("aria-selected")).toBe("true");
    expect(router.current()).toContain("view=100");

    const postCall = apiCalls.find((c) => c.method === "POST" && c.path === "/admin/_views/orders");
    expect(postCall?.body).toEqual({
      name: "Đơn chờ duyệt sáng",
      is_shared: true,
      state: {
        tab: "pending",
        filters: { status: "new" },
      },
    });

    // 2. Modify search while on the managed shortcut -> "Cập nhật lối tắt" appears and PATCHes state.
    await user.type(screen.getByRole("searchbox", { name: /Tìm không cần dấu/ }), "Lan");
    const updateBtn = await screen.findByRole("button", { name: "Cập nhật lối tắt" });
    await user.click(updateBtn);
    await waitFor(() => {
      const patchStateCall = apiCalls.find(
        (c) =>
          c.method === "PATCH" &&
          c.path === "/admin/_views/orders/100" &&
          typeof (c.body as { state?: unknown })?.state === "object",
      );
      expect(patchStateCall?.body).toEqual({
        state: {
          tab: "pending",
          q: "Lan",
          filters: { status: "new" },
        },
      });
    });

    // 3. Rename the active shortcut from its trailing "…" menu.
    await user.click(screen.getByRole("button", { name: "Thao tác lối tắt Đơn chờ duyệt sáng" }));
    await user.click(await screen.findByRole("menuitem", { name: "Đổi tên lối tắt" }));
    const renameDialog = screen.getByRole("dialog", { name: "Đổi tên lối tắt" });
    const nameInput = within(renameDialog).getByLabelText("Tên lối tắt");
    await user.clear(nameInput);
    await user.type(nameInput, "Đơn ưu tiên sáng");
    await user.click(within(renameDialog).getByRole("button", { name: "Lưu" }));

    await waitFor(() =>
      expect(within(screen.getByRole("tablist", { name: "Lối tắt" })).getByRole("tab", { name: "Đơn ưu tiên sáng" })).toBeTruthy(),
    );

    // 4. Delete the shortcut and confirm URL returns cleanly to default tab.
    await user.click(screen.getByRole("button", { name: "Thao tác lối tắt Đơn ưu tiên sáng" }));
    await user.click(await screen.findByRole("menuitem", { name: "Xóa lối tắt" }));
    const confirmDialog = screen.getByRole("dialog", { name: 'Xóa lối tắt "Đơn ưu tiên sáng"?' });
    await user.click(within(confirmDialog).getByRole("button", { name: "Xóa" }));

    await waitFor(() =>
      expect(within(screen.getByRole("tablist", { name: "Lối tắt" })).queryByRole("tab", { name: "Đơn ưu tiên sáng" })).toBeNull(),
    );
    expect(router.current()).toBe("/admin/orders");
  },
    15_000,
  );
});
