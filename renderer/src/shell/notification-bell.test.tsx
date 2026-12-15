// Topbar notification bell and inbox drawer tests:
// hidden without page.notifications, badge count, 4 drawer states (3-row skeleton, empty all/unread, error + retry,
// list with status dots, unread highlight and timezone formatting), unread filter query, mark-all-read hiding badge,
// internal vs unsafe href handling, Escape focus return, and visibility-gated polling.
import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createApiClient } from "../api/client";
import { createQueryClient } from "../api/queries";
import { createSessionGuard } from "../api/session-guard";
import { App } from "../app";
import { createRouter, goToLogin } from "../router";
import type { NotificationsConfig, NotificationsListResponse, Page, PanelNotificationItem } from "../schema";
import { boot, fixture, json, renderPanel, type Route } from "../test-utils/render-panel";
import { safeNotificationHref } from "./notification-bell";

const dashboardWithNotifications = (
  notifications: NotificationsConfig = { unread_count: 2 },
  timezone = "Asia/Ho_Chi_Minh",
): Page => {
  const page = structuredClone(fixture("page.shop-dashboard-notifications") as Page);
  page.notifications = notifications;
  page.panel.timezone = timezone;
  return page;
};

const shopNotifications = (): NotificationsListResponse =>
  structuredClone(fixture("notifications-list.shop") as NotificationsListResponse);

function setVisibility(state: DocumentVisibilityState) {
  Object.defineProperty(document, "visibilityState", {
    configurable: true,
    get: () => state,
  });
  document.dispatchEvent(new Event("visibilitychange"));
}

function notificationRoutes(options: {
  page?: Page;
  onList?: (unreadOnly: string | null) => Response;
  onRead?: (id: string) => Response;
  onReadAll?: () => Response;
}): Route[] {
  const dash = options.page ?? dashboardWithNotifications();
  return [
    (req) => {
      if (req.url.pathname === "/admin/_schema") {
        const page = req.url.searchParams.get("page") ?? "";
        if (page === "") return json(dash);
      }
      if (req.url.pathname === "/admin/_notifications" && req.method === "GET") {
        return options.onList ? options.onList(req.url.searchParams.get("unread_only")) : json(shopNotifications());
      }
      const readMatch = /^\/admin\/_notifications\/([^/]+)\/read$/.exec(req.url.pathname);
      if (readMatch && req.method === "POST") {
        return options.onRead ? options.onRead(decodeURIComponent(readMatch[1]!)) : json({ unread_count: 0 });
      }
      if (req.url.pathname === "/admin/_notifications/read-all" && req.method === "POST") {
        return options.onReadAll ? options.onReadAll() : json({ unread_count: 0 });
      }
      return undefined;
    },
  ];
}

afterEach(() => {
  vi.useRealTimers();
  setVisibility("visible");
  window.localStorage.clear();
  delete document.documentElement.dataset.theme;
  document.documentElement.lang = "";
});

describe("safeNotificationHref", () => {
  it("accepts internal paths starting with a single slash and rejects external or protocol-relative URLs", () => {
    expect(safeNotificationHref("/admin/orders/42")).toBe("/admin/orders/42");
    expect(safeNotificationHref("/admin/products/2/edit?tab=stock#top")).toBe("/admin/products/2/edit?tab=stock#top");
    expect(safeNotificationHref(undefined)).toBeNull();
    expect(safeNotificationHref("")).toBeNull();
    expect(safeNotificationHref("https://evil.example/phish")).toBeNull();
    expect(safeNotificationHref("http://evil.example/phish")).toBeNull();
    expect(safeNotificationHref("//evil.example/phish")).toBeNull();
    expect(safeNotificationHref("/..//evil.example/phish")).toBeNull();
    expect(safeNotificationHref("/\\evil.example")).toBeNull();
    expect(safeNotificationHref("javascript:alert(1)")).toBeNull();
  });
});

describe("NotificationBell on Topbar", () => {
  it("does not render a bell button when page.notifications is absent", async () => {
    renderPanel("/admin");
    const nav = await screen.findByRole("navigation");
    await within(nav).findByRole("link", { name: /Tổng quan/ });
    expect(screen.queryByRole("button", { name: /Thông báo/ })).toBeNull();
  });

  it("renders the bell with initial unread badge from page.notifications and hides badge at zero", async () => {
    const first = renderPanel("/admin", notificationRoutes({ page: dashboardWithNotifications({ unread_count: 2 }) }));
    const bell = await screen.findByRole("button", { name: "Thông báo, 2 chưa đọc" });
    expect(bell.querySelector("i")?.textContent).toBe("2");
    first.unmount();

    renderPanel("/admin", notificationRoutes({ page: dashboardWithNotifications({ unread_count: 0 }) }));
    const quietBell = await screen.findByRole("button", { name: "Thông báo" });
    expect(quietBell.querySelector("i")).toBeNull();
  });

  it("renders 3-row skeleton while loading, then renders list items with status dot, unread marker, body and panel timezone", async () => {
    const user = userEvent.setup();
    let resolveList!: (res: Response) => void;
    const dash = dashboardWithNotifications({ unread_count: 2 }, "UTC");

    window.history.replaceState(null, "", "/admin");
    const customFetch = (input: RequestInfo | URL): Promise<Response> => {
      const url = new URL(String(input), "http://panel.test");
      if (url.pathname === "/admin/_me") return Promise.resolve(json(fixture("me.admin")));
      if (url.pathname === "/admin/_schema") return Promise.resolve(json(dash));
      if (url.pathname === "/admin/_widgets/tong-quan") return Promise.resolve(json(fixture("stats-data.shop")));
      if (url.pathname === "/admin/_notifications") {
        return new Promise<Response>((resolve) => {
          resolveList = resolve;
        });
      }
      return Promise.resolve(json({ message: "Not Found" }, 404));
    };

    const router = createRouter();
    const api = createApiClient({
      base: boot.panel.path,
      guard: createSessionGuard({ reload: () => {}, toLogin: () => goToLogin(router, boot.panel.path) }),
      fetch: customFetch,
      cookie: () => "XSRF-TOKEN=t",
    });
    render(<App boot={boot} router={router} api={api} queryClient={createQueryClient()} />);

    const bell = await screen.findByRole("button", { name: "Thông báo, 2 chưa đọc" });
    await user.click(bell);

    const dialog = screen.getByRole("dialog", { name: "Thông báo" });
    const loading = within(dialog).getByRole("status", { name: "Đang tải thông báo" });
    expect(within(loading).getAllByRole("listitem")).toHaveLength(3);

    await act(async () => {
      resolveList(json(shopNotifications()));
    });

    const list = await within(dialog).findByRole("list", { name: "Danh sách thông báo" });
    const items = within(list).getAllByRole("listitem");
    expect(items).toHaveLength(3);

    // Unread item has bold ink title, bg-brand unread dot, body, and UTC-formatted timestamp (08:15+07:00 → 01:15).
    const firstTitle = within(items[0]!).getByText("Đơn #DH-10482 đã thanh toán");
    expect(firstTitle.className).toContain("font-semibold");
    expect(items[0]!.querySelector(".bg-brand")).not.toBeNull();
    expect(within(items[0]!).getByText("Khách Lan Nguyễn vừa thanh toán 385.000 ₫.")).toBeTruthy();
    expect(within(items[0]!).getByText("16/12/2026 01:15")).toBeTruthy();

    // Read item uses muted text-ink-2 and has no unread brand dot (its status dot is warning → bg-warn-bar).
    const secondTitle = within(items[1]!).getByText("Croissant bơ sắp hết tồn kho");
    expect(secondTitle.className).toContain("text-ink-2");
    expect(items[1]!.querySelector(".bg-warn-bar")).not.toBeNull();
    expect(items[1]!.querySelector(".bg-brand")).toBeNull();

    // Badge updates to unread_count from the list response (1).
    expect(screen.getByRole("button", { name: "Thông báo, 1 chưa đọc" }).querySelector("i")?.textContent).toBe("1");
  });

  it("renders empty states for both all and unread filters, and sends unread_only=true when switching filter", async () => {
    const user = userEvent.setup();
    const { sent } = renderPanel(
      "/admin",
      notificationRoutes({
        page: dashboardWithNotifications({ unread_count: 0 }),
        onList: () => json({ unread_count: 0, items: [] }),
      }),
    );

    await user.click(await screen.findByRole("button", { name: "Thông báo" }));
    const dialog = screen.getByRole("dialog", { name: "Thông báo" });

    expect(await within(dialog).findByText("Chưa có thông báo nào")).toBeTruthy();
    expect(sent("GET", "_notifications")[0]!.url.searchParams.get("unread_only")).toBe("false");

    await user.click(within(dialog).getByRole("tab", { name: "Chưa đọc" }));
    expect(await within(dialog).findByText("Không còn thông báo chưa đọc")).toBeTruthy();
    expect(sent("GET", "_notifications")[1]!.url.searchParams.get("unread_only")).toBe("true");
  });

  it("renders ErrorState with Retry button and recovers when retried", async () => {
    const user = userEvent.setup();
    let attempt = 0;
    renderPanel(
      "/admin",
      notificationRoutes({
        onList: () => {
          attempt++;
          if (attempt === 1) return json({ message: "Database unavailable" }, 500);
          return json(shopNotifications());
        },
      }),
    );

    await user.click(await screen.findByRole("button", { name: /Thông báo/ }));
    const dialog = screen.getByRole("dialog", { name: "Thông báo" });

    expect(await within(dialog).findByText("Không tải được thông báo")).toBeTruthy();
    expect(within(dialog).queryByText("Database unavailable")).toBeNull();

    await user.click(within(dialog).getByRole("button", { name: "Thử lại" }));
    expect(await within(dialog).findByText("Đơn #DH-10482 đã thanh toán")).toBeTruthy();
  });

  it("marks all notifications read and hides the bell badge", async () => {
    const user = userEvent.setup();
    const { sent } = renderPanel("/admin", notificationRoutes({ onReadAll: () => json({ unread_count: 0 }) }));

    await user.click(await screen.findByRole("button", { name: "Thông báo, 2 chưa đọc" }));
    const dialog = screen.getByRole("dialog", { name: "Thông báo" });
    await within(dialog).findByText("Đơn #DH-10482 đã thanh toán");

    const markAll = within(dialog).getByRole("button", { name: "Đánh dấu đã đọc hết" });
    expect((markAll as HTMLButtonElement).disabled).toBe(false);
    await user.click(markAll);

    await waitFor(() => {
      const bell = screen.getByRole("button", { name: "Thông báo" });
      expect(bell.querySelector("i")).toBeNull();
    });
    expect(sent("POST", "_notifications/read-all")).toHaveLength(1);
    expect((within(dialog).getByRole("button", { name: "Đánh dấu đã đọc hết" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("clicking an item with internal href marks it read, closes Drawer, and navigates SPA", async () => {
    const user = userEvent.setup();
    const { router, sent } = renderPanel(
      "/admin",
      notificationRoutes({
        onRead: () => json({ unread_count: 0 }),
      }),
    );

    await user.click(await screen.findByRole("button", { name: /Thông báo/ }));
    const dialog = screen.getByRole("dialog", { name: "Thông báo" });
    await user.click(await within(dialog).findByRole("button", { name: /Đơn #DH-10482 đã thanh toán/ }));

    await waitFor(() => {
      expect(router.current()).toBe("/admin/orders/10482");
    });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(sent("POST", "_notifications/019b2a10-0001-7000-8000-000000000001/read")).toHaveLength(1);
  });

  it("clicking an item without href or with external/protocol-relative href marks read without navigating", async () => {
    const user = userEvent.setup();
    const items: PanelNotificationItem[] = [
      {
        id: "n-plain",
        status: "info",
        title: "Không có đường dẫn",
        read: false,
        created_at: "2026-12-16T08:15:00+07:00",
      },
      {
        id: "n-ext",
        status: "warning",
        title: "Liên kết ngoài miền",
        href: "https://evil.example/phish",
        read: false,
        created_at: "2026-12-16T08:10:00+07:00",
      },
      {
        id: "n-proto",
        status: "danger",
        title: "Liên kết hai gạch chéo",
        href: "//evil.example/phish",
        read: false,
        created_at: "2026-12-16T08:05:00+07:00",
      },
    ];
    let unread = 3;
    const { router, sent } = renderPanel(
      "/admin",
      notificationRoutes({
        page: dashboardWithNotifications({ unread_count: 3 }),
        onList: () => json({ unread_count: unread, items }),
        onRead: () => {
          unread = Math.max(0, unread - 1);
          return json({ unread_count: unread });
        },
      }),
    );

    await user.click(await screen.findByRole("button", { name: "Thông báo, 3 chưa đọc" }));
    const dialog = screen.getByRole("dialog", { name: "Thông báo" });

    await user.click(await within(dialog).findByRole("button", { name: /Không có đường dẫn/ }));
    await user.click(within(dialog).getByRole("button", { name: /Liên kết ngoài miền/ }));
    await user.click(within(dialog).getByRole("button", { name: /Liên kết hai gạch chéo/ }));

    await waitFor(() => {
      expect(sent("POST", "_notifications/n-proto/read")).toHaveLength(1);
    });
    expect(sent("POST", "_notifications/n-plain/read")).toHaveLength(1);
    expect(sent("POST", "_notifications/n-ext/read")).toHaveLength(1);
    expect(router.current()).toBe("/admin");
    expect(screen.getByRole("dialog", { name: "Thông báo" })).toBeTruthy();
  });

  it("closes Drawer on Escape and returns focus to the bell button", async () => {
    const user = userEvent.setup();
    renderPanel("/admin", notificationRoutes({}));

    const bell = await screen.findByRole("button", { name: /Thông báo/ });
    await user.click(bell);
    expect(screen.getByRole("dialog", { name: "Thông báo" })).toBeTruthy();

    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(document.activeElement).toBe(bell);
  });

  it("polls only while document is visible, pauses when hidden, resumes when visible, and skips polling without poll_seconds", async () => {
    vi.useFakeTimers();

    let unread = 2;
    const first = renderPanel(
      "/admin",
      notificationRoutes({
        page: dashboardWithNotifications({ unread_count: 2, poll_seconds: 60 }),
        onList: () => {
          unread += 1;
          return json({ unread_count: unread, items: [] });
        },
      }),
    );

    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(screen.getByRole("button", { name: "Thông báo, 2 chưa đọc" })).toBeTruthy();
    expect(first.sent("GET", "_notifications")).toHaveLength(0);

    // Visible: poll fires after 60 s and updates badge count.
    await act(async () => {
      await vi.advanceTimersByTimeAsync(60_000);
    });
    expect(first.sent("GET", "_notifications")).toHaveLength(1);
    expect(first.sent("GET", "_notifications")[0]!.url.searchParams.get("unread_only")).toBe("true");
    expect(screen.getByRole("button", { name: "Thông báo, 3 chưa đọc" }).querySelector("i")?.textContent).toBe("3");

    // Hidden: advancing 3 minutes triggers zero additional polls.
    act(() => {
      setVisibility("hidden");
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(180_000);
    });
    expect(first.sent("GET", "_notifications")).toHaveLength(1);

    // Visible again: polling resumes on the next 60 s tick.
    act(() => {
      setVisibility("visible");
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(60_000);
    });
    expect(first.sent("GET", "_notifications")).toHaveLength(2);
    expect(screen.getByRole("button", { name: "Thông báo, 4 chưa đọc" }).querySelector("i")?.textContent).toBe("4");

    first.unmount();

    // Without poll_seconds, no automatic polling happens.
    const second = renderPanel(
      "/admin",
      notificationRoutes({
        page: dashboardWithNotifications({ unread_count: 1 }),
      }),
    );
    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(screen.getByRole("button", { name: "Thông báo, 1 chưa đọc" })).toBeTruthy();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(300_000);
    });
    expect(second.sent("GET", "_notifications")).toHaveLength(0);
  });
});
