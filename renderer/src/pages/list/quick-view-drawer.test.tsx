// Quick-view drawer on resource list pages (`Table.quick_view`, schema v1.20):
// button & Space keyboard triggers, URL `?preview=<key>` history (`pushState` / `replaceState` / `history.back()`),
// rapid stepping without stale-response flashes, action execution with `expected_version` + filtered-out retention,
// nested overlay Escape stacking, and 403/404 in-drawer error handling.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createApiClient } from "../../api/client";
import { createQueryClient } from "../../api/queries";
import { createSessionGuard } from "../../api/session-guard";
import { App } from "../../app";
import { createRouter } from "../../router";
import type { Boot, InfolistRecord, Page, Rows } from "../../schema";

const dir = resolve(process.cwd(), "../schema/v1/fixtures");
const fixture = (name: string) => JSON.parse(readFileSync(`${dir}/${name}.json`, "utf8")) as unknown;
const boot = fixture("boot.shop") as Boot;

const customerListPage: Page = {
  schema: 1,
  panel: boot.panel,
  navigation: [
    {
      label: "Bán hàng",
      items: [{ label: "Khách hàng", page: "customers", icon: "users" }],
    },
  ],
  page: {
    kind: "list",
    title: "Khách hàng",
    resource: { slug: "customers", label: "Khách hàng", singular_label: "khách hàng" },
    can: { create: true, update: true, delete: true },
  },
  table: {
    columns: [
      { type: "text", name: "name", label: "Khách", searchable: true, sortable: true },
      { type: "text", name: "phone", label: "Điện thoại", mono: true },
      {
        type: "badge",
        name: "tier",
        label: "Hạng",
        options: [
          { value: "vip", label: "Thân thiết", color: "success" },
          { value: "regular", label: "Thường", color: "neutral" },
        ],
      },
    ],
    filters: [
      {
        type: "select",
        name: "tier",
        label: "Hạng",
        options: [
          { value: "vip", label: "Thân thiết" },
          { value: "regular", label: "Thường" },
        ],
      },
    ],
    actions: [{ type: "view" }, { type: "edit" }, { type: "delete" }],
    bulk_actions: [{ type: "bulk_delete" }],
    default_sort: { column: "name", direction: "asc" },
    quick_view: true,
  },
  infolist: {
    columns: 2,
    sections: [
      {
        title: "Hồ sơ khách hàng",
        columns: 2,
        entries: [
          { type: "text", name: "name", label: "Tên" },
          { type: "text", name: "phone", label: "Điện thoại", mono: true, copyable: true },
          {
            type: "badge",
            name: "tier",
            label: "Hạng",
            options: [
              { value: "vip", label: "Thân thiết", color: "success" },
              { value: "regular", label: "Thường", color: "neutral" },
            ],
          },
        ],
      },
    ],
  },
};

const baseRows: Rows = {
  data: [
    {
      _key: "1",
      name: "Lan Nguyễn",
      phone: "090***4567",
      tier: "regular",
      _can: { view: true, update: true, delete: true },
    },
    {
      _key: "2",
      name: "Hoàng Tú",
      phone: "091***1111",
      tier: "regular",
      _can: { view: true, update: true, delete: false },
    },
    {
      _key: "3",
      name: "Khách Bị Ẩn",
      phone: "098***9999",
      tier: "regular",
      _can: { view: false, update: false, delete: false },
    },
    {
      _key: "4",
      name: "Mai Khanh",
      phone: "093***2222",
      tier: "vip",
      _can: { view: true, update: true, delete: true },
    },
  ],
  current_page: 1,
  last_page: 1,
  per_page: 25,
  total: 4,
  from: 1,
  to: 4,
};

function makeInfolistRecord(key: string, name: string, phone: string, tier: string): InfolistRecord {
  return {
    key,
    data: { name, phone, tier },
    can: { view: true, update: true, delete: key !== "2" },
    version: `v1:ver-${key}-${tier}`,
    title: name,
    actions:
      tier === "vip"
        ? []
        : [
            {
              type: "custom",
              name: "upgrade-vip",
              label: "Nâng hạng Thân thiết",
              icon: "crown",
              color: "success",
              confirm: { kind: "confirm", title: "Nâng hạng khách hàng?" },
            },
          ],
  };
}

interface SetupOptions {
  path?: string;
  rows?: () => Rows;
  onInfolist?: (key: string) => Promise<Response> | Response;
  onAction?: (name: string, body: Record<string, unknown>) => Promise<Response> | Response;
}

function setup(opts: SetupOptions = {}) {
  const startPath = opts.path ?? "/admin/customers";
  window.history.replaceState(null, "", startPath);

  const records: Record<string, InfolistRecord> = {
    "1": makeInfolistRecord("1", "Lan Nguyễn", "0901234567", "regular"),
    "2": makeInfolistRecord("2", "Hoàng Tú", "0912221111", "regular"),
    "4": makeInfolistRecord("4", "Mai Khanh", "0934442222", "vip"),
  };

  let rowsCallCount = 0;
  const actionPayloads: Array<{ name: string; body: Record<string, unknown> }> = [];

  const fetchFn: typeof fetch = async (input, init) => {
    const url = new URL(String(input), "http://panel.test");
    if (url.pathname === "/admin/_me") {
      return new Response(JSON.stringify(fixture("me.admin")), { status: 200 });
    }
    if (url.pathname === "/admin/_schema") {
      return new Response(JSON.stringify(customerListPage), { status: 200 });
    }
    if (url.pathname === "/admin/_rows/customers") {
      rowsCallCount++;
      return new Response(JSON.stringify(opts.rows ? opts.rows() : baseRows), { status: 200 });
    }
    if (url.pathname.startsWith("/admin/_infolist/customers/")) {
      const key = url.pathname.split("/").pop() ?? "";
      if (opts.onInfolist) return opts.onInfolist(key);
      const rec = records[key];
      if (!rec) return new Response(JSON.stringify({ message: "Not found." }), { status: 404 });
      return new Response(JSON.stringify(rec), { status: 200 });
    }
    if (url.pathname.startsWith("/admin/_action/customers/")) {
      const name = url.pathname.split("/").pop() ?? "";
      const body = init?.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : {};
      actionPayloads.push({ name, body });
      if (opts.onAction) return opts.onAction(name, body);
      const key = String(body.key ?? "");
      if (name === "upgrade-vip" && records[key]) {
        records[key] = makeInfolistRecord(
          key,
          String(records[key].data.name),
          String(records[key].data.phone),
          "vip",
        );
      }
      return new Response(
        JSON.stringify({
          notification: { status: "success", title: "Đã nâng hạng Thân thiết." },
        }),
        { status: 200 },
      );
    }
    return new Response(JSON.stringify({ message: "Not found." }), { status: 404 });
  };

  const router = createRouter();
  const api = createApiClient({
    base: boot.panel.path,
    guard: createSessionGuard({ reload: () => {}, toLogin: () => {} }),
    fetch: fetchFn,
    cookie: () => "xsrf",
  });
  render(<App boot={boot} router={router} api={api} queryClient={createQueryClient()} />);
  return {
    router,
    records,
    getRowsCallCount: () => rowsCallCount,
    actionPayloads,
  };
}

describe("QuickViewDrawer on ListPage", () => {
  beforeEach(() => {
    window.history.replaceState(null, "", "/");
  });

  it("opens via row button, hides button when _can.view is false, steps with replaceState, and closes on Back / X via history.back()", async () => {
    const user = userEvent.setup();
    const pushSpy = vi.spyOn(window.history, "pushState");
    const replaceSpy = vi.spyOn(window.history, "replaceState");
    const { router } = setup();

    await screen.findByText("Lan Nguyễn");

    // Masked on the table; no quick-view button for row 3 (`_can.view: false`).
    expect(screen.getByText("090***4567")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Xem nhanh: Khách Bị Ẩn" })).toBeNull();

    pushSpy.mockClear();
    replaceSpy.mockClear();

    // Open row 1 -> pushState (?preview=1) and unmasked phone inside drawer.
    await user.click(screen.getByRole("button", { name: "Xem nhanh: Lan Nguyễn" }));
    expect(pushSpy).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(router.current()).toBe("/admin/customers?preview=1"));
    const drawer = await screen.findByRole("dialog", { name: "Lan Nguyễn" });
    expect(await within(drawer).findByText("0901234567")).toBeTruthy();
    expect(within(drawer).getByText("1 / 3")).toBeTruthy();
    expect((within(drawer).getByRole("button", { name: "Bản ghi trước" }) as HTMLButtonElement).disabled).toBe(true);

    // Step Next -> skips row 3 (`_can.view: false`), uses replaceState (no extra history step).
    pushSpy.mockClear();
    replaceSpy.mockClear();
    await user.click(within(drawer).getByRole("button", { name: "Bản ghi tiếp theo" }));
    expect(pushSpy).not.toHaveBeenCalled();
    expect(replaceSpy).toHaveBeenCalled();
    await waitFor(() => expect(router.current()).toBe("/admin/customers?preview=2"));
    expect(await within(drawer).findByText("0912221111")).toBeTruthy();
    expect(within(drawer).getByText("2 / 3")).toBeTruthy();

    await user.click(within(drawer).getByRole("button", { name: "Bản ghi tiếp theo" }));
    await waitFor(() => expect(router.current()).toBe("/admin/customers?preview=4"));
    expect(await within(drawer).findByText("0934442222")).toBeTruthy();
    expect((within(drawer).getByRole("button", { name: "Bản ghi tiếp theo" }) as HTMLButtonElement).disabled).toBe(true);

    // Closing via Close button uses history.back() (1 step back to /admin/customers).
    const backSpy = vi.spyOn(window.history, "back");
    await user.click(within(drawer).getByRole("button", { name: "Đóng" }));
    expect(backSpy).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(router.current()).toBe("/admin/customers"));
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Mai Khanh" })).toBeNull());

    pushSpy.mockRestore();
    replaceSpy.mockRestore();
    backSpy.mockRestore();
  });

  it("opens on Space when focused directly on tbody <tr> with preventDefault, and ignores Space on inputs, checkboxes, and buttons", async () => {
    const { router } = setup();
    await screen.findByText("Lan Nguyễn");

    // 1. Space inside search input must NOT open drawer.
    const searchInput = screen.getByRole("searchbox");
    searchInput.focus();
    const searchEvent = new KeyboardEvent("keydown", { key: " ", bubbles: true, cancelable: true });
    searchInput.dispatchEvent(searchEvent);
    expect(searchEvent.defaultPrevented).toBe(false);
    expect(router.current()).toBe("/admin/customers");

    // 2. Space on a row checkbox must NOT open drawer.
    const checkboxes = screen.getAllByRole("checkbox");
    const rowCheckbox = checkboxes[1]!;
    rowCheckbox.focus();
    const cbEvent = new KeyboardEvent("keydown", { key: " ", bubbles: true, cancelable: true });
    rowCheckbox.dispatchEvent(cbEvent);
    expect(router.current()).toBe("/admin/customers");

    // 3. Space on a row button must NOT be hijacked by the TR Space handler.
    const quickBtn = screen.getByRole("button", { name: "Xem nhanh: Lan Nguyễn" });
    quickBtn.focus();
    const btnEvent = new KeyboardEvent("keydown", { key: " ", bubbles: true, cancelable: true });
    quickBtn.dispatchEvent(btnEvent);
    expect(btnEvent.defaultPrevented).toBe(false);

    // 4. Space directly on a viewable tbody <tr> prevents page scroll and opens quick view!
    const rows = screen.getAllByRole("row");
    const firstDataRow = rows[1]!;
    firstDataRow.focus();
    const trEvent = new KeyboardEvent("keydown", { key: " ", bubbles: true, cancelable: true });
    act(() => {
      firstDataRow.dispatchEvent(trEvent);
    });
    expect(trEvent.defaultPrevented).toBe(true);
    await waitFor(() => expect(router.current()).toBe("/admin/customers?preview=1"));
    expect(await screen.findByRole("dialog", { name: "Lan Nguyễn" })).toBeTruthy();
  });

  it("drops stale slow responses when stepping Next rapidly so only the final record is shown", async () => {
    const user = userEvent.setup();
    let resolveKey1!: (res: Response) => void;
    let resolveKey2!: (res: Response) => void;

    setup({
      onInfolist: (key) => {
        if (key === "1") {
          return new Promise<Response>((res) => {
            resolveKey1 = res;
          });
        }
        if (key === "2") {
          return new Promise<Response>((res) => {
            resolveKey2 = res;
          });
        }
        return new Response(JSON.stringify(makeInfolistRecord("4", "Mai Khanh", "0934442222", "vip")), {
          status: 200,
        });
      },
    });

    await screen.findByText("Lan Nguyễn");
    await user.click(screen.getByRole("button", { name: "Xem nhanh: Lan Nguyễn" }));
    const drawer = await screen.findByRole("dialog");

    // Click Next twice rapidly while key 1 & key 2 are still pending!
    await user.click(within(drawer).getByRole("button", { name: "Bản ghi tiếp theo" }));
    await user.click(within(drawer).getByRole("button", { name: "Bản ghi tiếp theo" }));

    // Key 4 resolves immediately and is shown.
    expect(await within(drawer).findByText("0934442222")).toBeTruthy();

    // Now the slow responses for key 1 and key 2 finally resolve late!
    await act(async () => {
      resolveKey1(new Response(JSON.stringify(makeInfolistRecord("1", "Lan Nguyễn", "0901234567", "regular")), { status: 200 }));
      resolveKey2(new Response(JSON.stringify(makeInfolistRecord("2", "Hoàng Tú", "0912221111", "regular")), { status: 200 }));
    });

    // Drawer MUST still show key 4 and NEVER flash key 1 or key 2!
    expect(within(drawer).getByText("0934442222")).toBeTruthy();
    expect(within(drawer).queryByText("0901234567")).toBeNull();
    expect(within(drawer).queryByText("0912221111")).toBeNull();
  });

  it("runs action with expected_version, refreshes drawer and table, keeps drawer open if filtered out, and handles nested Escape", async () => {
    const user = userEvent.setup();
    let upgraded = false;
    const { actionPayloads, getRowsCallCount } = setup({
      // Simulate active filter hiding row 1 once upgraded to VIP!
      rows: () =>
        upgraded
          ? {
              ...baseRows,
              data: baseRows.data.filter((r) => r._key !== "1"),
              total: 3,
              to: 3,
            }
          : baseRows,
      onAction: (_name, body) => {
        upgraded = true;
        expect(body.expected_version).toBe("v1:ver-1-regular");
        return new Response(
          JSON.stringify({ notification: { status: "success", title: "Đã nâng hạng Thân thiết." } }),
          { status: 200 },
        );
      },
    });

    await screen.findByText("Lan Nguyễn");
    await user.click(screen.getByRole("button", { name: "Xem nhanh: Lan Nguyễn" }));
    const drawer = await screen.findByRole("dialog", { name: "Lan Nguyễn" });
    await within(drawer).findByText("0901234567");

    // Open confirm dialog, press Escape -> ONLY confirm dialog closes, QuickViewDrawer stays open!
    await user.click(within(drawer).getByRole("button", { name: "Nâng hạng Thân thiết" }));
    await screen.findByRole("dialog", { name: "Nâng hạng khách hàng?" });
    fireEvent.keyDown(document, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Nâng hạng khách hàng?" })).toBeNull());
    expect(screen.getByRole("dialog", { name: "Lan Nguyễn" })).toBeTruthy();

    // Open confirm dialog again and confirm -> sends expected_version, refreshes drawer + rows,
    // and keeps drawer open on record 1 even though record 1 dropped out of the filtered table!
    const rowsBefore = getRowsCallCount();
    await user.click(within(drawer).getByRole("button", { name: "Nâng hạng Thân thiết" }));
    const confirm2 = await screen.findByRole("dialog", { name: "Nâng hạng khách hàng?" });
    await user.click(within(confirm2).getByRole("button", { name: "Nâng hạng Thân thiết" }));

    await waitFor(() => expect(actionPayloads).toHaveLength(1));
    await waitFor(() => expect(getRowsCallCount()).toBeGreaterThan(rowsBefore));
    // Record 1 is no longer in the table, yet the drawer stays open showing record 1's updated data!
    await waitFor(() => expect(screen.queryByText("090***4567")).toBeNull());
    expect(screen.getByRole("dialog", { name: "Lan Nguyễn" })).toBeTruthy();
    expect(within(drawer).getByText("0901234567")).toBeTruthy();
  });

  it("shows 403/404 error inside drawer from shared URL without breaking the list, and closes via replaceState", async () => {
    const user = userEvent.setup();
    const backSpy = vi.spyOn(window.history, "back");
    const { router } = setup({
      path: "/admin/customers?preview=999",
      onInfolist: () => new Response(JSON.stringify({ message: "Forbidden." }), { status: 403 }),
    });

    // Background table loads cleanly.
    expect(await screen.findByText("Lan Nguyễn")).toBeTruthy();
    // Drawer shows error inside and Close button uses replaceState (NOT history.back()).
    const drawer = await screen.findByRole("dialog");
    expect(await within(drawer).findByText("Không có quyền")).toBeTruthy();
    const footerClose = within(drawer).getAllByRole("button", { name: "Đóng" }).at(-1)!;
    await user.click(footerClose);
    expect(backSpy).not.toHaveBeenCalled();
    await waitFor(() => expect(router.current()).toBe("/admin/customers"));
    backSpy.mockRestore();
  });
});
