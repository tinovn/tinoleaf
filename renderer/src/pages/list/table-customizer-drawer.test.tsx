// Table customizer Drawer & useTablePreferences (schema/v1 1.15) Vitest suite:
// - default_hidden_columns start hidden and can be turned on;
// - locked_columns stay pinned (disabled Switch) and cannot be hidden;
// - keyboard drag-and-drop reorders columns and updates table header order;
// - density toggles between "default" (Thoáng) and "compact" (Gọn);
// - persisted mode loads via GET /_table-preferences/{key}, debounces PUT (300 ms), resets via DELETE;
// - non-persisted mode falls back cleanly to localStorage without hitting the server;
// - a column with `hide_below: "xl"` is off below 1280 px until the user turns it on, in this browser only;
// - axe WCAG 2.2 AA check passes with drawer open.
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { resolve } from "node:path";
import { QueryClientProvider } from "@tanstack/react-query";
import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createApiClient } from "../../api/client";
import { createQueryClient, queryKeys } from "../../api/queries";
import { createSessionGuard } from "../../api/session-guard";
import { TextProvider } from "../../i18n";
import { createRouter, RouterContext } from "../../router";
import type { Page, Rows, Table, TablePreferencePayload } from "../../schema";
import { TinoUIProvider, ToastProvider } from "../../tino-ui";
import { ApiContext } from "../../api/queries";
import { windowOf } from "../../test-utils/window-of";
import { ListPage } from "./list-page";
import { tablePreferenceStorageKey } from "./use-table-preferences";

const req = createRequire(resolve(process.cwd(), "package.json"));
const axe = createRequire(req.resolve("@axe-core/playwright"))("axe-core") as {
  run(
    context: Document | Element,
    options?: { runOnly?: { type: "tag"; values: string[] }; rules?: Record<string, { enabled: boolean }> },
  ): Promise<{ violations: Array<{ id: string; help: string }> }>;
};
const WCAG_TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];

const dir = resolve(process.cwd(), "../schema/v1/fixtures");
const ordersCustomizableFixture = JSON.parse(
  readFileSync(`${dir}/page.shop-orders-customizable.json`, "utf8"),
) as Page;

const sampleRows: Rows = {
  current_page: 1,
  from: 1,
  to: 1,
  last_page: 1,
  per_page: 25,
  total: 1,
  data: [
    {
      _key: "1",
      _can: { view: true, update: true, delete: false },
      code: "DH-001",
      "customer.name": "Lê Thị Lan",
      total: 450000,
      placed_at: "2026-12-20T09:00:00Z",
      note: "Giao trước 10 giờ",
    },
  ],
};

interface HarnessOptions {
  persisted?: boolean;
  initialServerPref?: TablePreferencePayload;
  /** Columns with `hide_below: "xl"`. */
  wideOnly?: readonly string[];
}

function renderCustomizableList(opts: HarnessOptions = {}) {
  const persisted = opts.persisted ?? true;
  const page: Page = {
    ...ordersCustomizableFixture,
    table: {
      ...ordersCustomizableFixture.table!,
      columns: ordersCustomizableFixture.table!.columns.map((column) =>
        opts.wideOnly?.includes(column.name) ? { ...column, hide_below: "xl" } : column,
      ) as Table["columns"],
      customizable: persisted
        ? ordersCustomizableFixture.table!.customizable
        : {
            locked_columns: ordersCustomizableFixture.table!.customizable!.locked_columns,
            default_hidden_columns: ordersCustomizableFixture.table!.customizable!.default_hidden_columns,
            default_density: ordersCustomizableFixture.table!.customizable!.default_density,
          },
    },
  };

  let serverPref: TablePreferencePayload = opts.initialServerPref ?? {
    column_order: ["code", "customer.name", "total", "placed_at", "note"],
    hidden_columns: ["note"],
    density: "default",
  };
  const calls: Array<{ method: string; path: string; body?: unknown }> = [];

  const fetchImpl: typeof fetch = async (input, init) => {
    const url = new URL(String(input), "http://panel.test");
    const method = (init?.method ?? "GET").toUpperCase();
    const rawBody = typeof init?.body === "string" ? JSON.parse(init.body) : undefined;
    calls.push({ method, path: url.pathname, body: rawBody });

    if (url.pathname === "/admin/_me") {
      return new Response(JSON.stringify({ id: "7", name: "Admin", email: "admin@shop.vn" }), { status: 200 });
    }
    if (url.pathname === "/admin/_rows/orders") {
      return new Response(JSON.stringify(sampleRows), { status: 200 });
    }
    if (url.pathname === "/admin/_table-preferences/orders") {
      if (method === "GET") {
        return new Response(JSON.stringify(serverPref), { status: 200 });
      }
      if (method === "PUT") {
        serverPref = rawBody as TablePreferencePayload;
        return new Response(JSON.stringify(serverPref), { status: 200 });
      }
      if (method === "DELETE") {
        serverPref = {
          column_order: ["code", "customer.name", "total", "placed_at", "note"],
          hidden_columns: ["note"],
          density: "default",
        };
        return new Response(null, { status: 204 });
      }
    }
    return new Response(JSON.stringify({ message: "Not found" }), { status: 404 });
  };

  const queryClient = createQueryClient();
  queryClient.setQueryData(queryKeys.me(), { id: "7", name: "Admin", email: "admin@shop.vn" });
  const api = createApiClient({
    base: "/admin",
    guard: createSessionGuard({ reload: () => {}, toLogin: () => {} }),
    fetch: fetchImpl,
    cookie: () => "XSRF-TOKEN=test",
  });
  const router = createRouter();

  const view = render(
    <QueryClientProvider client={queryClient}>
      <ApiContext.Provider value={api}>
        <RouterContext.Provider value={router}>
          <TextProvider locale="vi">
            <TinoUIProvider>
              <ToastProvider>
                <ListPage page={page} table={page.table!} />
              </ToastProvider>
            </TinoUIProvider>
          </TextProvider>
        </RouterContext.Provider>
      </ApiContext.Provider>
    </QueryClientProvider>,
  );

  return { ...view, calls, getServerPref: () => serverPref };
}

describe("TableCustomizerDrawer & useTablePreferences", () => {
  beforeEach(() => {
    window.localStorage.clear();
    window.history.replaceState(null, "", "/admin/orders");
  });

  afterEach(() => {
    window.localStorage.clear();
  });

  it("hides default_hidden_columns, lets user toggle columns, reorder by keyboard, switch density, and reset (persisted)", async () => {
    const user = userEvent.setup();
    const { calls } = renderCustomizableList({ persisted: true });

    // Wait for rows to render; `Ghi chú` starts hidden, `Mã đơn` is visible.
    expect(await screen.findByText("DH-001")).toBeTruthy();
    expect(screen.queryByRole("columnheader", { name: /Ghi chú/ })).toBeNull();
    expect(screen.getByRole("columnheader", { name: /Mã đơn/ })).toBeTruthy();

    // Open customizer drawer
    await user.click(screen.getByRole("button", { name: "Tùy chỉnh bảng" }));
    await screen.findByRole("switch", { name: "Hiển thị cột Mã đơn" });
    const dialog = screen.getByRole("dialog", { name: "Tùy chỉnh bảng" });

    // Pinned column switch is disabled and shows "Cố định" badge
    const codeSwitch = within(dialog).getByRole("switch", { name: "Hiển thị cột Mã đơn" });
    expect((codeSwitch as HTMLButtonElement).disabled).toBe(true);
    expect(within(dialog).getByText("Cố định")).toBeTruthy();

    // Turn on `Ghi chú`
    const noteSwitch = within(dialog).getByRole("switch", { name: "Hiển thị cột Ghi chú" });
    expect(noteSwitch.getAttribute("aria-checked")).toBe("false");
    await user.click(noteSwitch);
    expect(noteSwitch.getAttribute("aria-checked")).toBe("true");
    expect(screen.getByRole("columnheader", { name: /Ghi chú/ })).toBeTruthy();
    expect(screen.getByText("Giao trước 10 giờ")).toBeTruthy();

    // Switch density to "Gọn" (compact)
    await user.click(within(dialog).getByRole("tab", { name: "Gọn" }));
    await waitFor(
      () => {
        // On a slow machine the column alone is saved first.
        const putCall = calls.findLast((c) => c.method === "PUT" && c.path === "/admin/_table-preferences/orders");
        expect(putCall).toBeTruthy();
        expect(putCall?.body).toMatchObject({
          hidden_columns: [],
          density: "compact",
        });
      },
      { timeout: 2000 },
    );

    // Keyboard reorder: pick up `Tổng` handle, move up one slot (before `Khách hàng`), and drop
    const totalHandle = within(dialog).getByRole("button", { name: /Tổng/ });
    totalHandle.focus();
    await user.keyboard(" ");
    await user.keyboard("{ArrowUp}");
    await user.keyboard(" ");

    const headers = screen.getAllByRole("columnheader").map((h) => h.textContent ?? "");
    const totalIdx = headers.findIndex((h) => h.includes("Tổng"));
    const customerIdx = headers.findIndex((h) => h.includes("Khách hàng"));
    expect(totalIdx).toBeGreaterThan(-1);
    expect(customerIdx).toBeGreaterThan(-1);
    expect(totalIdx).toBeLessThan(customerIdx);

    // Axe accessibility check with drawer open
    const a11y = await axe.run(dialog, {
      runOnly: { type: "tag", values: WCAG_TAGS },
      rules: { "color-contrast": { enabled: false } },
    });
    expect(a11y.violations).toEqual([]);

    // Reset to default -> calls DELETE, restores hidden `Ghi chú` and `default` density
    await user.click(within(dialog).getByRole("button", { name: "Đặt lại mặc định" }));
    await waitFor(() => {
      expect(calls.some((c) => c.method === "DELETE" && c.path === "/admin/_table-preferences/orders")).toBe(true);
    });
    expect(screen.queryByRole("columnheader", { name: /Ghi chú/ })).toBeNull();
    expect(within(dialog).getByRole("tab", { name: "Thoáng" }).getAttribute("aria-selected")).toBe("true");
  });

  it("falls back to localStorage when panel persistence is off without calling _table-preferences", async () => {
    const user = userEvent.setup();
    const { calls, unmount } = renderCustomizableList({ persisted: false });

    expect(await screen.findByText("DH-001")).toBeTruthy();
    expect(screen.queryByRole("columnheader", { name: /Ghi chú/ })).toBeNull();

    await user.click(screen.getByRole("button", { name: "Tùy chỉnh bảng" }));
    const dialog = await screen.findByRole("dialog", { name: "Tùy chỉnh bảng" });
    await user.click(within(dialog).getByRole("switch", { name: "Hiển thị cột Ghi chú" }));
    await user.click(within(dialog).getByRole("tab", { name: "Gọn" }));

    const key = tablePreferenceStorageKey("admin", "7", "orders");
    const stored = JSON.parse(window.localStorage.getItem(key) ?? "{}") as TablePreferencePayload;
    expect(stored.density).toBe("compact");
    expect(stored.hidden_columns).toEqual([]);
    expect(calls.filter((c) => c.path.includes("_table-preferences"))).toEqual([]);

    // Remount restores from localStorage
    unmount();
    renderCustomizableList({ persisted: false });
    expect(await screen.findByRole("columnheader", { name: /Ghi chú/ })).toBeTruthy();
  });

  describe("columns left out below 1280 px", () => {
    const wideOnly = ["code", "customer.name", "placed_at", "note"];
    // The sorted column also says how it is sorted.
    const heads = () =>
      screen
        .getAllByRole("columnheader")
        .map((head) => head.textContent!.replace(/Đang sắp xếp.*/, ""))
        .filter((label) => label !== "Thao tác");
    const openMenu = async (user: ReturnType<typeof userEvent.setup>) => {
      await user.click(screen.getByRole("button", { name: "Tùy chỉnh bảng" }));
      const dialog = await screen.findByRole("dialog", { name: "Tùy chỉnh bảng" });
      return (label: string) => within(dialog).getByRole("switch", { name: `Hiển thị cột ${label}` });
    };
    const puts = (calls: Array<{ method: string }>) => calls.filter((call) => call.method === "PUT").length;

    afterEach(() => vi.unstubAllGlobals());

    it("lists them as off, and lets the user turn one on and off again without changing the wide table", async () => {
      const size = windowOf(1200);
      const user = userEvent.setup();
      const { calls, unmount } = renderCustomizableList({ wideOnly });
      await screen.findByText("DH-001");
      // The pinned column stays.
      expect(heads()).toEqual(["Mã đơn", "Tổng"]);

      let toggle = await openMenu(user);
      expect(toggle("Lúc đặt").getAttribute("aria-checked")).toBe("false");
      await user.click(toggle("Lúc đặt"));
      expect(toggle("Lúc đặt").getAttribute("aria-checked")).toBe("true");
      expect(heads()).toEqual(["Mã đơn", "Tổng", "Lúc đặt"]);

      // Still there after a reload, also with the saved preference of the server.
      unmount();
      const again = renderCustomizableList({ wideOnly });
      await screen.findByText("DH-001");
      expect(heads()).toEqual(["Mã đơn", "Tổng", "Lúc đặt"]);

      toggle = await openMenu(user);
      await user.click(toggle("Lúc đặt"));
      expect(heads()).toEqual(["Mã đơn", "Tổng"]);
      act(() => size.resize(1440));
      expect(heads()).toEqual(["Mã đơn", "Khách hàng", "Tổng", "Lúc đặt"]);
      expect(toggle("Lúc đặt").getAttribute("aria-checked")).toBe("true");
      // The choice is about this screen: nothing went to the server.
      await new Promise((done) => setTimeout(done, 400));
      expect(puts(calls) + puts(again.calls)).toBe(0);
    });

    it("shows one that starts hidden once the user turned it on, in every browser", async () => {
      windowOf(1200);
      const user = userEvent.setup();
      const { getServerPref, unmount } = renderCustomizableList({ wideOnly });
      await screen.findByText("DH-001");
      let toggle = await openMenu(user);
      await user.click(toggle("Ghi chú"));
      expect(heads()).toEqual(["Mã đơn", "Tổng", "Ghi chú"]);
      await waitFor(() => expect(getServerPref().hidden_columns).toEqual([]));

      // In another browser of this user the saved preference alone says so.
      unmount();
      window.localStorage.clear();
      const again = renderCustomizableList({ wideOnly, initialServerPref: getServerPref() });
      expect(await screen.findByRole("columnheader", { name: /Ghi chú/ })).toBeTruthy();
      expect(heads()).toEqual(["Mã đơn", "Tổng", "Ghi chú"]);
      toggle = await openMenu(user);
      await user.click(toggle("Ghi chú"));
      expect(heads()).toEqual(["Mã đơn", "Tổng"]);
      await waitFor(() => expect(again.getServerPref().hidden_columns).toEqual(["note"]));
    });

    it("goes back to the width rule with a reset", async () => {
      windowOf(1200);
      const user = userEvent.setup();
      renderCustomizableList({ wideOnly, persisted: false });
      await screen.findByText("DH-001");
      const toggle = await openMenu(user);
      await user.click(toggle("Khách hàng"));
      expect(heads()).toEqual(["Mã đơn", "Khách hàng", "Tổng"]);
      await user.click(screen.getByRole("button", { name: "Đặt lại mặc định" }));
      expect(heads()).toEqual(["Mã đơn", "Tổng"]);
      expect(window.localStorage.length).toBe(0);
    });
  });

  it("restores server-saved preferences even when localStorage is empty", async () => {
    renderCustomizableList({
      persisted: true,
      initialServerPref: {
        column_order: ["code", "total", "customer.name", "placed_at", "note"],
        hidden_columns: [],
        density: "compact",
      },
    });

    expect(await screen.findByRole("columnheader", { name: /Ghi chú/ })).toBeTruthy();
    const headers = screen.getAllByRole("columnheader").map((h) => h.textContent ?? "");
    expect(headers.findIndex((h) => h.includes("Tổng"))).toBeLessThan(
      headers.findIndex((h) => h.includes("Khách hàng")),
    );
  });
});
