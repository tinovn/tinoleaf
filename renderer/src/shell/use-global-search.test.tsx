// Panel-wide global search (⌘K / Ctrl+K): hidden without page.global_search, shortcuts open TopbarSearchPanel,
// 180 ms debounce + AbortController cancellation, 15 s cache, accent-insensitive nav matches before _search hits,
// ArrowDown + Enter navigation to hit.href, and Enter fallback to ?q= on list or first searchable resource.
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createApiClient } from "../api/client";
import { createQueryClient } from "../api/queries";
import { createSessionGuard } from "../api/session-guard";
import { App } from "../app";
import { createRouter, goToLogin } from "../router";
import type { GlobalSearchHit, GlobalSearchResponse, Page } from "../schema";
import { boot, fixture, json, renderPanel, type Route } from "../test-utils/render-panel";
import { foldVietnamese, type HostSearch } from "./use-global-search";

const dashboardWithSearch = (): Page => structuredClone(fixture("page.shop-dashboard-search") as Page);
const productsWithSearch = (): Page => ({
  ...structuredClone(fixture("page.shop-products-list") as Page),
  global_search: { placeholder: "Tìm đơn hàng, sản phẩm, khách hàng…" },
});
const shopHits = (): GlobalSearchResponse => structuredClone(fixture("global-search.shop") as GlobalSearchResponse);

function searchRoutes(
  hitsHandler: (q: string) => Response = () => json(shopHits()),
  overrides: { dashboard?: Page; products?: Page } = {},
): Route[] {
  const dash = overrides.dashboard ?? dashboardWithSearch();
  const prods = overrides.products ?? productsWithSearch();
  return [
    (req) => {
      if (req.url.pathname === "/admin/_schema") {
        const page = req.url.searchParams.get("page") ?? "";
        if (page === "") return json(dash);
        if (page === "products") return json(prods);
        if (page === "orders") {
          return json({
            ...prods,
            page: {
              ...prods.page,
              title: "Đơn hàng",
              resource: { slug: "orders", label: "Đơn hàng", singular_label: "đơn hàng" },
            },
          });
        }
      }
      if (req.url.pathname === "/admin/_search") {
        return hitsHandler(req.url.searchParams.get("q") ?? "");
      }
      if (req.url.pathname === "/admin/_rows/orders") {
        return json(fixture("rows.shop-orders"));
      }
      return undefined;
    },
  ];
}

async function waitForSearchReady() {
  await waitFor(() => {
    expect(document.querySelector('[aria-keyshortcuts="Meta+K Control+K"]')).not.toBeNull();
  });
}

async function openSearchPanel(modifier: "ctrl" | "meta" = "ctrl") {
  await waitForSearchReady();
  fireEvent.keyDown(document, modifier === "ctrl" ? { key: "k", ctrlKey: true } : { key: "k", metaKey: true });
  const panel = await waitFor(() => {
    const el = document.querySelector("[data-topbar-search-panel]");
    expect(el).not.toBeNull();
    return el as HTMLElement;
  });
  const input = within(panel).getByRole("combobox");
  return { panel, input };
}

afterEach(() => {
  vi.useRealTimers();
  window.localStorage.clear();
  delete document.documentElement.dataset.theme;
  document.documentElement.lang = "";
});

describe("foldVietnamese", () => {
  it("folds Vietnamese accents, đ/Đ and letter case", () => {
    expect(foldVietnamese("Đơn hàng")).toBe("don hang");
    expect(foldVietnamese("Bánh mì nguyên cám")).toBe("banh mi nguyen cam");
    expect(foldVietnamese("SẢN PHẨM")).toBe("san pham");
  });
});

describe("global search on Topbar", () => {
  it("renders no search box and ignores ⌘K / Ctrl+K when page.global_search is absent", async () => {
    renderPanel("/admin");
    const nav = await screen.findByRole("navigation");
    await within(nav).findByRole("link", { name: /Tổng quan/ });

    expect(document.querySelector('[aria-keyshortcuts="Meta+K Control+K"]')).toBeNull();
    fireEvent.keyDown(document, { key: "k", ctrlKey: true });
    fireEvent.keyDown(document, { key: "k", metaKey: true });
    expect(document.querySelector("[data-topbar-search-panel]")).toBeNull();
  });

  it("opens TopbarSearchPanel on Control+K and Meta+K with configured placeholder", async () => {
    renderPanel("/admin", searchRoutes());

    // Control+K opens the Topbar dropdown panel (not a center dialog).
    const { input } = await openSearchPanel("ctrl");
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(input.getAttribute("placeholder")).toBe("Tìm đơn hàng, sản phẩm, khách hàng…");

    // Escape closes it; Meta+K opens it again.
    fireEvent.keyDown(document, { key: "Escape" });
    await waitFor(() => expect(document.querySelector("[data-topbar-search-panel]")).toBeNull());

    await openSearchPanel("meta");
    expect(document.querySelector("[data-topbar-search-panel]")).not.toBeNull();
  });

  it("debounces 180 ms and aborts superseded in-flight requests via AbortController", async () => {
    window.history.replaceState(null, "", "/admin");
    const searchCalls: Array<{ q: string; signal: AbortSignal | undefined; resolve: (res: Response) => void }> = [];
    const dash = dashboardWithSearch();

    const customFetch = (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
      const url = new URL(String(input), "http://panel.test");
      if (url.pathname === "/admin/_me") return Promise.resolve(json(fixture("me.admin")));
      if (url.pathname === "/admin/_schema") return Promise.resolve(json(dash));
      if (url.pathname === "/admin/_widgets/tong-quan") return Promise.resolve(json(fixture("stats-data.shop")));
      if (url.pathname === "/admin/_search") {
        return new Promise<Response>((resolve, reject) => {
          const signal = init?.signal ?? undefined;
          if (signal?.aborted) {
            reject(new DOMException("Aborted", "AbortError"));
            return;
          }
          signal?.addEventListener(
            "abort",
            () => {
              reject(new DOMException("Aborted", "AbortError"));
            },
            { once: true },
          );
          searchCalls.push({ q: url.searchParams.get("q") ?? "", signal, resolve });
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
    await waitForSearchReady();

    vi.useFakeTimers();
    fireEvent.keyDown(document, { key: "k", ctrlKey: true });
    const panel = document.querySelector<HTMLElement>("[data-topbar-search-panel]")!;
    expect(panel).not.toBeNull();
    const input = within(panel).getByRole("combobox");

    // Rapid typing inside 180 ms collapses into one request.
    fireEvent.change(input, { target: { value: "b" } });
    await act(async () => {
      vi.advanceTimersByTime(100);
    });
    fireEvent.change(input, { target: { value: "banh" } });
    await act(async () => {
      vi.advanceTimersByTime(179);
    });
    expect(searchCalls).toHaveLength(0);

    await act(async () => {
      vi.advanceTimersByTime(1);
    });
    expect(searchCalls).toHaveLength(1);
    expect(searchCalls[0]!.q).toBe("banh");
    expect(searchCalls[0]!.signal?.aborted).toBe(false);

    // Typing again while the first request is still pending aborts it immediately.
    fireEvent.change(input, { target: { value: "banh mi" } });
    expect(searchCalls[0]!.signal?.aborted).toBe(true);
    expect(searchCalls).toHaveLength(1);

    await act(async () => {
      vi.advanceTimersByTime(180);
    });
    expect(searchCalls).toHaveLength(2);
    expect(searchCalls[1]!.q).toBe("banh mi");
    expect(searchCalls[1]!.signal?.aborted).toBe(false);

    vi.useRealTimers();
    await act(async () => {
      searchCalls[1]!.resolve(json({ hits: [shopHits().hits[1]!] }));
    });
    await waitFor(() => {
      expect(within(panel).getByRole("option", { name: /Bánh mì nguyên cám/ })).toBeTruthy();
    });
  });

  it("shows accent-insensitive navigation matches first, then _search hits", async () => {
    const user = userEvent.setup();
    renderPanel(
      "/admin",
      searchRoutes(() => json({ hits: [shopHits().hits[0]!] })),
    );

    const { panel, input } = await openSearchPanel("ctrl");
    await user.type(input, "don hang");

    // Quick navigation match appears immediately, followed by server hit after debounce.
    await waitFor(() => {
      const options = within(panel).getAllByRole("option");
      expect(options).toHaveLength(2);
      expect(options[0]!.textContent).toContain("Đơn hàng");
      expect(options[0]!.textContent).toContain("Trang · Bán hàng");
      expect(options[1]!.textContent).toContain("DH-10482");
      expect(options[1]!.textContent).toContain("Đơn hàng · Khách: Lan Nguyễn");
    });
  });

  it("navigates to hit.href with ArrowDown + Enter and ignores unsafe external hrefs", async () => {
    const user = userEvent.setup();
    const { router } = renderPanel(
      "/admin",
      searchRoutes(() =>
        json({
          hits: [
            ...shopHits().hits,
            {
              resource: "orders",
              resource_label: "Đơn hàng",
              key: "999",
              title: "Unsafe hit",
              href: "//evil.test/phish",
            },
          ],
        }),
      ),
    );

    const { panel, input } = await openSearchPanel("ctrl");
    await user.type(input, "lan");

    await waitFor(() => {
      expect(within(panel).getAllByRole("option")).toHaveLength(3);
    });
    expect(within(panel).queryByRole("option", { name: /Unsafe hit/ })).toBeNull();

    await user.keyboard("{ArrowDown}{Enter}");
    await waitFor(() => {
      expect(router.current()).toBe("/admin/products/1/edit");
    });
    expect(document.querySelector("[data-topbar-search-panel]")).toBeNull();
  });

  it("Enter with no matching options applies ?q= on a searchable list page", async () => {
    const user = userEvent.setup();
    const { router } = renderPanel(
      "/admin/products",
      searchRoutes(() => json({ hits: [] })),
    );

    const { input } = await openSearchPanel("ctrl");
    await user.type(input, "khong-co{Enter}");

    await waitFor(() => {
      expect(router.current()).toBe("/admin/products?q=khong-co");
    });
  });

  it("Enter with no matching options on dashboard navigates to first searchable resource with ?q=", async () => {
    const user = userEvent.setup();
    const { router } = renderPanel(
      "/admin",
      searchRoutes(() => json({ hits: [] })),
    );

    const { input } = await openSearchPanel("ctrl");
    await user.type(input, "ma-don-moi{Enter}");

    await waitFor(() => {
      expect(router.current()).toBe("/admin/orders?q=ma-don-moi");
    });
  });

  it("caches results for 15 seconds under [panel, 'global-search', trimmedQuery]", async () => {
    const user = userEvent.setup();
    const { sent } = renderPanel("/admin", searchRoutes());

    const { panel, input } = await openSearchPanel("ctrl");
    await user.type(input, "banh");

    await waitFor(() => {
      expect(within(panel).getByRole("option", { name: /Bánh mì nguyên cám/ })).toBeTruthy();
    });
    expect(sent("GET", "_search")).toHaveLength(1);

    await user.clear(input);
    await user.type(input, "  banh  ");
    await waitFor(() => {
      expect(within(panel).getByRole("option", { name: /Bánh mì nguyên cám/ })).toBeTruthy();
    });
    expect(sent("GET", "_search")).toHaveLength(1);
  });

  it("shows localized validation message above 100 characters without requesting _search", async () => {
    const { sent } = renderPanel("/admin", searchRoutes());

    const { panel, input } = await openSearchPanel("ctrl");
    fireEvent.change(input, { target: { value: "a".repeat(101) } });

    expect(await within(panel).findByText("Từ khoá tìm kiếm tối đa 100 ký tự.")).toBeTruthy();
    expect(sent("GET", "_search")).toHaveLength(0);
  });

  it("shows localized retry-after message on 429 without exposing raw server text", async () => {
    const user = userEvent.setup();
    renderPanel(
      "/admin",
      searchRoutes(() => json({ message: "Too Many Attempts." }, 429, { "Retry-After": "30" })),
    );

    const { panel, input } = await openSearchPanel("ctrl");
    await user.type(input, "banh");

    expect(await within(panel).findByText("Thử lại sau 30 giây.")).toBeTruthy();
    expect(within(panel).queryByText("Too Many Attempts.")).toBeNull();
  });
});

describe("search of the host application (mount({ search }))", () => {
  const hit = (over: Partial<GlobalSearchHit> = {}): GlobalSearchHit => ({
    resource: "orders",
    resource_label: "Đơn hàng",
    key: "10482",
    title: "Đơn 10482",
    subtitle: "Lan Nguyễn",
    href: "/admin/orders/10482",
    ...over,
  });
  const plainDashboard = () => {
    const page = dashboardWithSearch();
    delete page.global_search;
    return page;
  };
  const plainProducts = () => {
    const page = productsWithSearch();
    delete page.global_search;
    return page;
  };
  const open = (path: string, search: HostSearch, dashboard = plainDashboard()) =>
    renderPanel(path, searchRoutes(undefined, { dashboard, products: plainProducts() }), undefined, { search });

  it("shows the box without page.global_search and lists menu matches before the hits of load, never calling _search", async () => {
    const user = userEvent.setup();
    const load = vi.fn<HostSearch["load"]>(() => Promise.resolve([hit()]));
    const { sent, router } = open("/admin", { placeholder: "Tìm khách, đơn", load });
    const { panel, input } = await openSearchPanel();
    expect(input.getAttribute("placeholder")).toBe("Tìm khách, đơn");
    await user.type(input, "  don ");
    await within(panel).findByRole("option", { name: /Đơn 10482/ });
    const options = within(panel).getAllByRole("option");
    expect(options[0]!.textContent).toContain("Đơn hàng");
    expect(options.at(-1)!.textContent).toContain("Đơn 10482");
    expect(load).toHaveBeenCalledTimes(1);
    expect(load.mock.calls[0]![0]).toBe("don");
    expect(load.mock.calls[0]![1]).toBeInstanceOf(AbortSignal);
    expect(sent("GET", "_search")).toHaveLength(0);
    await user.click(options.at(-1)!);
    expect(router.current()).toBe("/admin/orders/10482");
  });

  it("answers in place of _search on a page that has global_search too", async () => {
    const user = userEvent.setup();
    const { sent } = open("/admin", { load: () => Promise.resolve([hit()]) }, dashboardWithSearch());
    const { panel, input } = await openSearchPanel();
    await user.type(input, "10482");
    await within(panel).findByRole("option", { name: /Đơn 10482/ });
    expect(sent("GET", "_search")).toHaveLength(0);
  });

  it("aborts the running load when the user types on", async () => {
    const user = userEvent.setup();
    const calls: Array<{ query: string; signal: AbortSignal }> = [];
    const load: HostSearch["load"] = (query, signal) => {
      calls.push({ query, signal });
      return query === "104" ? new Promise(() => {}) : Promise.resolve([hit()]);
    };
    open("/admin", { load });
    const { panel, input } = await openSearchPanel();
    await user.type(input, "104");
    await waitFor(() => expect(calls.at(-1)?.query).toBe("104"));
    const first = calls.at(-1)!;
    expect(first.signal.aborted).toBe(false);
    await user.type(input, "82");
    expect(first.signal.aborted).toBe(true);
    await within(panel).findByRole("option", { name: /Đơn 10482/ });
    expect(calls.at(-1)!.query).toBe("10482");
  });

  it("shows the usual text when load fails, not the error of the application", async () => {
    const user = userEvent.setup();
    open("/admin", { load: () => Promise.reject(new Error("ECONNREFUSED")) });
    const { panel, input } = await openSearchPanel();
    await user.type(input, "10482");
    await within(panel).findByText("Không thể tìm kiếm lúc này. Thử lại sau.");
    expect(panel.textContent).not.toContain("ECONNREFUSED");
  });

  it("drops hits that lead out of the panel", async () => {
    const user = userEvent.setup();
    open("/admin", {
      load: () =>
        Promise.resolve([
          hit({ key: "1", title: "Trang ngoài", href: "https://evil.test/admin" }),
          hit({ key: "2", title: "Ngoài panel", href: "/khac" }),
          hit(),
        ]),
    });
    const { panel, input } = await openSearchPanel();
    await user.type(input, "10482");
    await within(panel).findByRole("option", { name: /Đơn 10482/ });
    expect(within(panel).getAllByRole("option")).toHaveLength(1);
  });

  it("Enter without a result filters a searchable list and does nothing elsewhere", async () => {
    const user = userEvent.setup();
    const load: HostSearch["load"] = () => Promise.resolve([]);
    const { router } = open("/admin", { load });
    let { input } = await openSearchPanel();
    await user.type(input, "zzz{Enter}");
    expect(router.current()).toBe("/admin");

    act(() => router.navigate("/admin/products"));
    await screen.findByRole("heading", { level: 1, name: "Sản phẩm" });
    ({ input } = await openSearchPanel());
    await user.type(input, "zzz{Enter}");
    expect(router.current()).toBe("/admin/products?q=zzz");
  });
});
