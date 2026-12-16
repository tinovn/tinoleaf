// Record view page (Infolist) tests: all 6 entry types, VND & timezone formatting, CopyButton, empty placeholder,
// unknown entry fallback, Edit/Delete policy gating, custom headerActions slot, loading/error/delete states,
// and ViewAction row links + menu on ListPage.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createApiClient } from "../api/client";
import { ApiContext, createQueryClient } from "../api/queries";
import { createSessionGuard } from "../api/session-guard";
import { App } from "../app";
import { TextProvider } from "../i18n";
import { createRouter, RouterContext } from "../router";
import type { Boot, InfolistRecord, Page, Rows } from "../schema";
import { TinoUIProvider, ToastProvider } from "../tino-ui";
import { ViewPage } from "./view-page";

const dir = resolve(process.cwd(), "../schema/v1/fixtures");
const fixture = <T,>(name: string): T => JSON.parse(readFileSync(`${dir}/${name}.json`, "utf8")) as T;
const boot = fixture<Boot>("boot.shop");

function renderApp(
  path: string,
  handler: (url: URL, init?: RequestInit) => Response | Promise<Response>,
) {
  window.history.replaceState(null, "", path);
  const router = createRouter();
  const api = createApiClient({
    base: boot.panel.path,
    guard: createSessionGuard({ reload: () => {}, toLogin: () => {} }),
    fetch: async (input, init) => handler(new URL(String(input), "http://panel.test"), init),
    cookie: () => "",
  });
  const { container } = render(<App boot={boot} router={router} api={api} queryClient={createQueryClient()} />);
  return { router, container };
}

describe("view page", () => {
  beforeEach(() => {
    window.history.replaceState(null, "", "/");
  });

  it("renders all 6 entry types with VND money, panel timezone date, copy button, and zero form inputs", async () => {
    const user = userEvent.setup();
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText },
      configurable: true,
    });

    const pageDoc = fixture<Page>("page.shop-order-view");
    const recDoc = fixture<InfolistRecord>("infolist-record.shop-order");
    const meDoc = fixture("me.admin");

    renderApp("/admin/orders/1", (url) => {
      if (url.pathname === "/admin/_me") return new Response(JSON.stringify(meDoc), { status: 200 });
      if (url.pathname === "/admin/_schema") return new Response(JSON.stringify(pageDoc), { status: 200 });
      if (url.pathname === "/admin/_infolist/orders/1") return new Response(JSON.stringify(recDoc), { status: 200 });
      return new Response(JSON.stringify({ message: "Not Found" }), { status: 404 });
    });

    expect(await screen.findByRole("heading", { name: "10482" })).toBeTruthy();
    // Sidebar keeps "Đơn hàng" active on the view route.
    const mainNav = screen.getByRole("navigation", { name: "Menu chính" });
    const ordersNav = within(mainNav).getByRole("link", { name: /Đơn hàng/ });
    expect(ordersNav.getAttribute("aria-current")).toBe("page");

    // 1. TextEntry (mono + copyable + relationship)
    expect(await screen.findByText("Mã đơn")).toBeTruthy();
    expect(screen.getByText("Lan Nguyễn")).toBeTruthy();
    const copyBtn = screen.getByRole("button", { name: "Sao chép mã đơn" });
    await user.click(copyBtn);
    expect(writeText).toHaveBeenCalledWith("10482");

    // 2. BadgeEntry
    expect(screen.getByText("Chờ xử lý")).toBeTruthy();

    // 3. BooleanEntry (custom false_label)
    expect(screen.getByText("Chưa thanh toán")).toBeTruthy();

    // 4. DateEntry (datetime in Asia/Ho_Chi_Minh)
    expect(screen.getByText("14/12/2026 09:30")).toBeTruthy();

    // 5. NumberEntry with suffix
    expect(screen.getByText("3 món")).toBeTruthy();

    // 6. MoneyEntry in VND
    expect(screen.getByText("450.000 đ")).toBeTruthy();

    // Action buttons: Edit link + Delete button
    const editLink = screen.getByRole("link", { name: "Sửa" });
    expect(editLink.getAttribute("href")).toBe("/admin/orders/1/edit");
    expect(screen.getByRole("button", { name: "Xoá" })).toBeTruthy();

    // Strictly read-only: no <input>, <textarea>, <select> on the view page.
    expect(document.querySelectorAll("input, textarea, select").length).toBe(0);
  });

  it("renders placeholder or em-dash for empty entry values and hides Edit/Delete when denied by policy", async () => {
    const pageDoc = fixture<Page>("page.shop-order-view");
    pageDoc.page.can = { create: false, update: false, delete: false };
    const recDoc = fixture<InfolistRecord>("infolist-record.shop-order");
    recDoc.data["customer.name"] = null;
    recDoc.data.paid = true;
    recDoc.data.total = null;
    recDoc.can = { view: true, update: false, delete: false };
    const meDoc = fixture("me.admin");

    renderApp("/admin/orders/1", (url) => {
      if (url.pathname === "/admin/_me") return new Response(JSON.stringify(meDoc), { status: 200 });
      if (url.pathname === "/admin/_schema") return new Response(JSON.stringify(pageDoc), { status: 200 });
      if (url.pathname === "/admin/_infolist/orders/1") return new Response(JSON.stringify(recDoc), { status: 200 });
      return new Response(JSON.stringify({ message: "Not Found" }), { status: 404 });
    });

    expect(await screen.findByText("Khách lẻ")).toBeTruthy();
    expect(screen.getByText("Đã thanh toán")).toBeTruthy();
    expect(screen.getByText("—")).toBeTruthy();
    expect(screen.queryByRole("link", { name: "Sửa" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Xoá" })).toBeNull();
  });

  it("shows loading skeleton, then error state with retry, and recovers on retry", async () => {
    const user = userEvent.setup();
    const pageDoc = fixture<Page>("page.shop-order-view");
    const recDoc = fixture<InfolistRecord>("infolist-record.shop-order");
    const meDoc = fixture("me.admin");
    let attempts = 0;

    renderApp("/admin/orders/1", (url) => {
      if (url.pathname === "/admin/_me") return new Response(JSON.stringify(meDoc), { status: 200 });
      if (url.pathname === "/admin/_schema") return new Response(JSON.stringify(pageDoc), { status: 200 });
      if (url.pathname === "/admin/_infolist/orders/1") {
        attempts += 1;
        if (attempts === 1) return new Response(JSON.stringify({ message: "Server error" }), { status: 500 });
        return new Response(JSON.stringify(recDoc), { status: 200 });
      }
      return new Response(JSON.stringify({ message: "Not Found" }), { status: 404 });
    });

    expect(await screen.findByText("Không tải được dữ liệu")).toBeTruthy();
    expect(screen.getByText(/HTTP 500/)).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Thử lại" }));
    expect(await screen.findByText("Lan Nguyễn")).toBeTruthy();
  });

  it("supports headerActions and renderActions slots without depending on custom action code", async () => {
    const pageDoc = fixture<Page>("page.shop-order-view");
    const recDoc = fixture<InfolistRecord>("infolist-record.shop-order");
    const router = createRouter();
    const api = createApiClient({
      base: "/admin",
      guard: createSessionGuard({ reload: () => {}, toLogin: () => {} }),
      fetch: async () => new Response(JSON.stringify(recDoc), { status: 200 }),
      cookie: () => "",
    });

    render(
      <QueryClientProvider client={createQueryClient()}>
        <ApiContext.Provider value={api}>
          <RouterContext.Provider value={router}>
            <TextProvider locale="vi">
              <TinoUIProvider>
                <ToastProvider>
                  <ViewPage
                    page={pageDoc}
                    infolist={pageDoc.infolist!}
                    headerActions={<button type="button">In hoá đơn</button>}
                    renderActions={({ actions }) => (
                      <span>{`${actions.length} thao tác tuỳ chọn`}</span>
                    )}
                  />
                </ToastProvider>
              </TinoUIProvider>
            </TextProvider>
          </RouterContext.Provider>
        </ApiContext.Provider>
      </QueryClientProvider>,
    );

    expect(await screen.findByText("Lan Nguyễn")).toBeTruthy();
    expect(screen.getByRole("button", { name: "In hoá đơn" })).toBeTruthy();
    expect(screen.getByText("2 thao tác tuỳ chọn")).toBeTruthy();
  });

  it("deletes the record after confirmation and redirects back to the resource list", async () => {
    const user = userEvent.setup();
    const pageDoc = fixture<Page>("page.shop-order-view");
    const recDoc = fixture<InfolistRecord>("infolist-record.shop-order");
    const listDoc = fixture<Page>("page.shop-orders-actions");
    const rowsDoc = fixture<Rows>("rows.shop-orders");
    const meDoc = fixture("me.admin");
    let deleted = false;

    const { router } = renderApp("/admin/orders/1", (url, init) => {
      if (url.pathname === "/admin/_me") return new Response(JSON.stringify(meDoc), { status: 200 });
      if (url.pathname === "/admin/_schema") {
        const p = url.searchParams.get("page");
        return new Response(JSON.stringify(p === "orders" ? listDoc : pageDoc), { status: 200 });
      }
      if (url.pathname === "/admin/_infolist/orders/1") return new Response(JSON.stringify(recDoc), { status: 200 });
      if (url.pathname === "/admin/_rows/orders") return new Response(JSON.stringify(rowsDoc), { status: 200 });
      if (url.pathname === "/admin/_records/orders/1" && init?.method === "DELETE") {
        deleted = true;
        return new Response(null, { status: 204 });
      }
      return new Response(JSON.stringify({ message: "Not Found" }), { status: 404 });
    });

    expect(await screen.findByText("Lan Nguyễn")).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Xoá" }));
    const dialog = await screen.findByRole("dialog");
    await user.click(within(dialog).getByRole("button", { name: "Xoá" }));

    await waitFor(() => expect(deleted).toBe(true));
    await waitFor(() => expect(router.current()).toBe("/admin/orders"));
  });

  it("runs the record's page actions from the header and reloads the record afterwards", async () => {
    const user = userEvent.setup();
    const pageDoc = fixture<Page>("page.shop-order-view");
    const recDoc = fixture<InfolistRecord>("infolist-record.shop-order");
    const meDoc = fixture("me.admin");
    let reads = 0;
    let sent: unknown;

    renderApp("/admin/orders/1", (url, init) => {
      if (url.pathname === "/admin/_me") return new Response(JSON.stringify(meDoc), { status: 200 });
      if (url.pathname === "/admin/_schema") return new Response(JSON.stringify(pageDoc), { status: 200 });
      if (url.pathname === "/admin/_infolist/orders/1") {
        reads += 1;
        return new Response(JSON.stringify(recDoc), { status: 200 });
      }
      if (url.pathname === "/admin/_action/orders/confirm-order" && init?.method === "POST") {
        sent = JSON.parse(String(init.body));
        return new Response(JSON.stringify({ notification: { status: "success", title: "Đã xác nhận đơn 10482" } }), {
          status: 200,
        });
      }
      return new Response(JSON.stringify({ message: "Not Found" }), { status: 404 });
    });

    expect(await screen.findByText("Lan Nguyễn")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Huỷ đơn" })).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Xác nhận & giao" }));
    const dialog = await screen.findByRole("dialog");
    await user.click(within(dialog).getByRole("button", { name: "Xác nhận" }));

    await waitFor(() => expect(sent).toEqual({ key: "1" }));
    expect(await screen.findByText("Đã xác nhận đơn 10482")).toBeTruthy();
    await waitFor(() => expect(reads).toBeGreaterThan(1));
  });

  it("list page links rows with ViewAction + _can.view to the view route and shows Xem in row menu", async () => {
    const user = userEvent.setup();
    const listDoc = fixture<Page>("page.shop-orders-actions");
    const rowsDoc = fixture<Rows>("rows.shop-orders");
    const viewDoc = fixture<Page>("page.shop-order-view");
    const recDoc = fixture<InfolistRecord>("infolist-record.shop-order");
    const meDoc = fixture("me.admin");

    const { router } = renderApp("/admin/orders", (url) => {
      if (url.pathname === "/admin/_me") return new Response(JSON.stringify(meDoc), { status: 200 });
      if (url.pathname === "/admin/_schema") {
        const p = url.searchParams.get("page");
        return new Response(JSON.stringify(p === "orders/1" ? viewDoc : listDoc), { status: 200 });
      }
      if (url.pathname === "/admin/_rows/orders") return new Response(JSON.stringify(rowsDoc), { status: 200 });
      if (url.pathname === "/admin/_infolist/orders/1") return new Response(JSON.stringify(recDoc), { status: 200 });
      return new Response(JSON.stringify({ message: "Not Found" }), { status: 404 });
    });

    expect(await screen.findByText("10482")).toBeTruthy();
    const menuBtn = screen.getByRole("button", { name: "Thao tác cho 10482" });
    await user.click(menuBtn);
    const viewItem = await screen.findByRole("menuitem", { name: "Xem" });
    await user.click(viewItem);

    await waitFor(() => expect(router.current()).toBe("/admin/orders/1"));
    expect(await screen.findByText("Thông tin đơn hàng")).toBeTruthy();
  });

  it("degrades an unknown entry type to UnsupportedNode while rendering known entries", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    try {
      const pageDoc = fixture<Page>("page.shop-order-view");
      const recDoc = fixture<InfolistRecord>("infolist-record.shop-order");
      const infolistWithUnknown = structuredClone(pageDoc.infolist!);
      infolistWithUnknown.sections[0]!.entries.push({
        type: "sparkline",
        name: "trend",
        label: "Xu hướng",
      } as unknown as (typeof infolistWithUnknown.sections)[0]["entries"][number]);

      const router = createRouter();
      const api = createApiClient({
        base: "/admin",
        guard: createSessionGuard({ reload: () => {}, toLogin: () => {} }),
        fetch: async () => new Response(JSON.stringify(recDoc), { status: 200 }),
        cookie: () => "",
      });

      render(
        <QueryClientProvider client={createQueryClient()}>
          <ApiContext.Provider value={api}>
            <RouterContext.Provider value={router}>
              <TextProvider locale="vi">
                <TinoUIProvider>
                  <ToastProvider>
                    <ViewPage page={pageDoc} infolist={infolistWithUnknown} />
                  </ToastProvider>
                </TinoUIProvider>
              </TextProvider>
            </RouterContext.Provider>
          </ApiContext.Provider>
        </QueryClientProvider>,
      );

      expect(await screen.findByText("Lan Nguyễn")).toBeTruthy();
      expect(screen.getByText('Loại "sparkline" chưa được hỗ trợ')).toBeTruthy();
      expect(warn).toHaveBeenCalled();
    } finally {
      warn.mockRestore();
    }
  });

  it("renders TextEntry download link from _urls bypassing the SPA router and degrades unsafe URLs to text", async () => {
    const user = userEvent.setup();
    const pageDoc = fixture<Page>("page.shop-product-view-download");
    const recDoc = fixture<InfolistRecord>("infolist-record.shop-product-download");
    const meDoc = fixture("me.admin");

    const { router } = renderApp("/admin/products/1", (url) => {
      if (url.pathname === "/admin/_me") return new Response(JSON.stringify(meDoc), { status: 200 });
      if (url.pathname === "/admin/_schema") return new Response(JSON.stringify(pageDoc), { status: 200 });
      if (url.pathname === "/admin/_infolist/products/1") return new Response(JSON.stringify(recDoc), { status: 200 });
      return new Response(JSON.stringify({ message: "Not Found" }), { status: 404 });
    });

    const navigateSpy = vi.spyOn(router, "navigate");
    let seenDefaultPrevented: boolean | null = null;
    const stopJsdomNav = (e: MouseEvent) => {
      seenDefaultPrevented = e.defaultPrevented;
      e.preventDefault();
    };
    window.addEventListener("click", stopJsdomNav);

    try {
      const downloadLink = await screen.findByRole("link", { name: "banh-kem-dau-20cm.jpg" });
      expect(downloadLink.getAttribute("href")).toBe("/admin/_files/products/1/image_path");
      expect(downloadLink.hasAttribute("download")).toBe(true);
      expect(downloadLink.querySelector("svg")?.getAttribute("aria-hidden")).toBe("true");

      await user.click(downloadLink);
      expect(seenDefaultPrevented).toBe(false);
      expect(navigateSpy).not.toHaveBeenCalled();
    } finally {
      window.removeEventListener("click", stopJsdomNav);
    }
  });

  it("degrades invalid TextEntry _urls values to plain text", async () => {
    const pageDoc = fixture<Page>("page.shop-product-view-download");
    const recDoc = fixture<InfolistRecord>("infolist-record.shop-product-download");
    recDoc._urls = { original_image: "javascript:alert(1)" };
    const meDoc = fixture("me.admin");

    renderApp("/admin/products/1", (url) => {
      if (url.pathname === "/admin/_me") return new Response(JSON.stringify(meDoc), { status: 200 });
      if (url.pathname === "/admin/_schema") return new Response(JSON.stringify(pageDoc), { status: 200 });
      if (url.pathname === "/admin/_infolist/products/1") return new Response(JSON.stringify(recDoc), { status: 200 });
      return new Response(JSON.stringify({ message: "Not Found" }), { status: 404 });
    });

    expect(await screen.findByText("banh-kem-dau-20cm.jpg")).toBeTruthy();
    expect(screen.queryByRole("link", { name: "banh-kem-dau-20cm.jpg" })).toBeNull();
  });

  it("renders linked TextColumn in ListPage without going through router.navigate or triggering row navigation", async () => {
    const user = userEvent.setup();
    const listDoc = fixture<Page>("page.shop-orders-link-column");
    const rowsDoc = fixture<Rows>("rows.shop-orders-links");
    const meDoc = fixture("me.admin");

    const { router, container } = renderApp("/admin/orders", (url) => {
      if (url.pathname === "/admin/_me") return new Response(JSON.stringify(meDoc), { status: 200 });
      if (url.pathname === "/admin/_schema") return new Response(JSON.stringify(listDoc), { status: 200 });
      if (url.pathname === "/admin/_rows/orders") return new Response(JSON.stringify(rowsDoc), { status: 200 });
      return new Response(JSON.stringify({ message: "Not Found" }), { status: 404 });
    });

    const navigateSpy = vi.spyOn(router, "navigate");
    let seenDefaultPrevented: boolean | null = null;
    const stopJsdomNav = (e: MouseEvent) => {
      seenDefaultPrevented = e.defaultPrevented;
      e.preventDefault();
    };
    container.addEventListener("click", stopJsdomNav);

    try {
      const codeLink = await screen.findByRole("link", { name: "10482" });
      expect(codeLink.getAttribute("href")).toBe("/admin/orders/1");
      expect(codeLink.hasAttribute("download")).toBe(false);
      expect(codeLink.querySelector("svg")?.getAttribute("aria-hidden")).toBe("true");

      await user.click(codeLink);
      expect(seenDefaultPrevented).toBe(false);
      expect(navigateSpy).not.toHaveBeenCalled();
    } finally {
      container.removeEventListener("click", stopJsdomNav);
    }
  });
});
