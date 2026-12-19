// Working-context picker tests: single GET on frame mount, visibility rules (>= 2 choices), slot ordering
// after StaffBadge and PanelSwitcher, warn-once on errors/malformed payloads, PUT + invalidateQueries on 204,
// redirect to panel home when the open page returns 403/404 after refresh, error toast on 422, and axe.
import { createRequire } from "node:module";
import { resolve } from "node:path";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Boot, ContextChoices, Page, Rows } from "../schema";
import { boot, fixture, json, renderPanel, type Route } from "../test-utils/render-panel";
import { parseContextChoices } from "./context-picker";

interface AxeViolation {
  id: string;
  impact?: string | null;
  help: string;
  nodes: Array<{ target: string[] }>;
}

interface AxeRunner {
  run(
    context: Document | Element,
    options?: { runOnly?: { type: "tag"; values: string[] }; rules?: Record<string, { enabled: boolean }> },
  ): Promise<{ violations: AxeViolation[] }>;
}

const req = createRequire(resolve(process.cwd(), "package.json"));
const axe = createRequire(req.resolve("@axe-core/playwright"))("axe-core") as AxeRunner;
const WCAG_TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];

const ENDPOINT = "/shop/working-store";
const PICKER = { label: "Cửa hàng làm việc", endpoint: ENDPOINT } as const;

function bootWithPicker(extraPanel: Partial<Boot["panel"]> = {}): Boot {
  return {
    ...boot,
    panel: {
      ...boot.panel,
      context_picker: PICKER,
      ...extraPanel,
    },
  };
}

function pageWithPicker(fixtureName: string, extra: Partial<Page> = {}): Page {
  const base = fixture(fixtureName) as Page;
  return {
    ...base,
    ...extra,
    panel: {
      ...base.panel,
      context_picker: PICKER,
      ...(extra.panel ?? {}),
    },
  };
}

afterEach(() => {
  vi.restoreAllMocks();
  window.localStorage.clear();
  delete document.documentElement.dataset.theme;
  document.documentElement.lang = "";
});

describe("parseContextChoices", () => {
  it("accepts valid ContextChoices and rejects malformed shapes", () => {
    const valid = fixture("context-choices") as ContextChoices;
    expect(parseContextChoices(valid)).toEqual(valid);
    expect(
      parseContextChoices({
        value: "quan-1",
        options: [{ value: "quan-1", label: "Cửa hàng Quận 1" }],
      }),
    ).toEqual({
      value: "quan-1",
      options: [{ value: "quan-1", label: "Cửa hàng Quận 1" }],
    });

    // null value without all_label is invalid.
    expect(
      parseContextChoices({
        value: null,
        options: [{ value: "quan-1", label: "Cửa hàng Quận 1" }],
      }),
    ).toBeNull();
    // Selected value not in options is invalid.
    expect(
      parseContextChoices({
        value: "quan-9",
        options: [{ value: "quan-1", label: "Cửa hàng Quận 1" }],
      }),
    ).toBeNull();
    // Duplicate option values are invalid.
    expect(
      parseContextChoices({
        value: "quan-1",
        options: [
          { value: "quan-1", label: "A" },
          { value: "quan-1", label: "B" },
        ],
      }),
    ).toBeNull();
  });
});

describe("ContextPicker in PanelShell", () => {
  it("fetches GET endpoint once on frame mount, renders after StaffBadge and PanelSwitcher, and passes axe", async () => {
    const user = userEvent.setup();
    const choices: ContextChoices = {
      ...(fixture("context-choices") as ContextChoices),
      value: null,
    };
    const panels: Page["panels"] = [
      { id: "admin", name: "Quản trị Shop", path: "/admin", current: true },
      { id: "warehouse", name: "Bếp & Kho", path: "/warehouse" },
    ];
    const staffBoot = bootWithPicker({ area: "staff" });
    const routes: Route[] = [
      (r) => (r.url.pathname === ENDPOINT && r.method === "GET" ? json(choices) : undefined),
      (r) => {
        if (r.url.pathname !== "/admin/_schema") return undefined;
        const page = r.url.searchParams.get("page") ?? "";
        const name = page === "products" ? "page.shop-products-list" : "page.shop-dashboard";
        return json(pageWithPicker(name, { panels, panel: { ...boot.panel, area: "staff", context_picker: PICKER } }));
      },
    ];

    const view = renderPanel("/admin", routes, staffBoot);
    const pickerBtn = await screen.findByRole("button", { name: /Cửa hàng làm việc.*Tất cả cửa hàng/ });
    const panelBtn = screen.getByRole("button", { name: /Chuyển khu quản trị/ });
    const header = view.container.querySelector("header")!;
    const staffBadge = within(header).getByText("NHÂN VIÊN");

    // Slot left order: StaffBadge -> PanelSwitcher -> ContextPicker.
    expect(staffBadge.compareDocumentPosition(panelBtn) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(panelBtn.compareDocumentPosition(pickerBtn) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

    // Navigating inside the panel does NOT call GET endpoint a second time.
    const nav = screen.getByRole("navigation", { name: "Menu chính" });
    await user.click(within(nav).getByRole("link", { name: /Sản phẩm/ }));
    await screen.findByRole("table", { name: "Danh sách sản phẩm" });
    expect(view.requests.filter((r) => r.url.pathname === ENDPOINT && r.method === "GET")).toHaveLength(1);

    // Open listbox: all_label first, then options.
    await user.click(pickerBtn);
    const listbox = screen.getByRole("listbox", { name: "Cửa hàng làm việc" });
    const opts = within(listbox).getAllByRole("option");
    expect(opts.map((o) => o.textContent)).toEqual([
      "Tất cả cửa hàng",
      "Tiệm bánh Quận 1Chi nhánh chính",
      "Tiệm bánh Quận 3Bán mang đi",
      "Tiệm bánh Thủ Đức",
    ]);
    expect(opts[0]!.getAttribute("aria-selected")).toBe("true");

    const axeResults = await axe.run(view.container, {
      runOnly: { type: "tag", values: WCAG_TAGS },
      rules: { "color-contrast": { enabled: false } },
    });
    expect(axeResults.violations).toEqual([]);
  }, 15_000);

  it("hides silently when fewer than 2 choices are returned, and shows when 1 option + all_label = 2 choices", async () => {
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    const schemaRoute: Route = (r) =>
      r.url.pathname === "/admin/_schema" ? json(pageWithPicker("page.shop-dashboard")) : undefined;

    const single = renderPanel(
      "/admin",
      [
        schemaRoute,
        (r) =>
          r.url.pathname === ENDPOINT && r.method === "GET"
            ? json({ value: "quan-1", options: [{ value: "quan-1", label: "Cửa hàng Quận 1" }] })
            : undefined,
      ],
      bootWithPicker(),
    );
    await screen.findByRole("navigation", { name: "Menu chính" });
    await waitFor(() =>
      expect(single.requests.filter((r) => r.url.pathname === ENDPOINT && r.method === "GET")).toHaveLength(1),
    );
    expect(screen.queryByRole("button", { name: /Cửa hàng làm việc/ })).toBeNull();
    expect(warnSpy).not.toHaveBeenCalled();
    single.unmount();

    // 1 option + all_label = 2 choices -> shown.
    renderPanel(
      "/admin",
      [
        schemaRoute,
        (r) =>
          r.url.pathname === ENDPOINT && r.method === "GET"
            ? json({
                value: "quan-1",
                all_label: "Tất cả cửa hàng",
                options: [{ value: "quan-1", label: "Cửa hàng Quận 1" }],
              })
            : undefined,
      ],
      bootWithPicker(),
    );
    expect(await screen.findByRole("button", { name: /Cửa hàng làm việc.*Cửa hàng Quận 1/ })).toBeTruthy();
  });

  it("hides the picker and warns once when GET fails or returns malformed data without breaking the frame", async () => {
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    const schemaRoute: Route = (r) =>
      r.url.pathname === "/admin/_schema" ? json(pageWithPicker("page.shop-dashboard")) : undefined;

    const failedGet = renderPanel(
      "/admin",
      [schemaRoute, (r) => (r.url.pathname === ENDPOINT ? json({ message: "Server Error" }, 500) : undefined)],
      bootWithPicker(),
    );
    expect(await screen.findByRole("navigation", { name: "Menu chính" })).toBeTruthy();
    await waitFor(() => expect(warnSpy).toHaveBeenCalledTimes(1));
    expect(screen.queryByRole("button", { name: /Cửa hàng làm việc/ })).toBeNull();
    failedGet.unmount();

    warnSpy.mockClear();
    const badPayload = renderPanel(
      "/admin",
      [
        schemaRoute,
        (r) => (r.url.pathname === ENDPOINT ? json({ value: null, options: [{ value: "a", label: "A" }] }) : undefined),
      ],
      bootWithPicker(),
    );
    expect(await screen.findByRole("navigation", { name: "Menu chính" })).toBeTruthy();
    await waitFor(() => expect(warnSpy).toHaveBeenCalledTimes(1));
    expect(screen.queryByRole("button", { name: /Cửa hàng làm việc/ })).toBeNull();
    badPayload.unmount();
  });

  it("selecting another option sends PUT { value }, updates title, and refreshes active queries", async () => {
    const user = userEvent.setup();
    let currentStore: string | null = null;
    const choices = fixture("context-choices") as ContextChoices;
    const baseRows = fixture("rows.shop-products") as Rows;

    const routes: Route[] = [
      (r) => {
        if (r.url.pathname === ENDPOINT && r.method === "GET") {
          return json({ ...choices, value: currentStore });
        }
        if (r.url.pathname === ENDPOINT && r.method === "PUT") {
          currentStore = (r.body as { value: string | null }).value;
          return new Response(null, { status: 204 });
        }
        if (r.url.pathname === "/admin/_schema") {
          return json(pageWithPicker("page.shop-products-list"));
        }
        if (r.url.pathname === "/admin/_rows/products") {
          const rows =
            currentStore === "quan-1"
              ? {
                  ...baseRows,
                  data: [{ ...baseRows.data[0]!, name: "Bánh mì Quận 1" }],
                }
              : baseRows;
          return json(rows);
        }
        return undefined;
      },
    ];

    const view = renderPanel("/admin/products", routes, bootWithPicker());
    await screen.findByRole("table", { name: "Danh sách sản phẩm" });
    const initialRowsCount = view.sent("GET", "_rows/products").length;

    const pickerBtn = await screen.findByRole("button", { name: /Cửa hàng làm việc.*Tất cả cửa hàng/ });
    await user.click(pickerBtn);
    await user.click(screen.getByRole("option", { name: /Tiệm bánh Quận 1/ }));

    await waitFor(() =>
      expect(view.requests.filter((r) => r.url.pathname === ENDPOINT && r.method === "PUT")).toHaveLength(1),
    );
    expect(view.requests.find((r) => r.url.pathname === ENDPOINT && r.method === "PUT")?.body).toEqual({
      value: "quan-1",
    });
    expect(await screen.findByRole("button", { name: /Cửa hàng làm việc.*Tiệm bánh Quận 1/ })).toBeTruthy();
    expect(await screen.findByText("Bánh mì Quận 1")).toBeTruthy();
    expect(view.sent("GET", "_rows/products").length).toBeGreaterThan(initialRowsCount);

    // Switch back to all_label (value: null).
    await user.click(screen.getByRole("button", { name: /Cửa hàng làm việc.*Tiệm bánh Quận 1/ }));
    await user.click(screen.getByRole("option", { name: "Tất cả cửa hàng" }));
    await waitFor(() =>
      expect(view.requests.filter((r) => r.url.pathname === ENDPOINT && r.method === "PUT")).toHaveLength(2),
    );
    expect(view.requests.filter((r) => r.url.pathname === ENDPOINT && r.method === "PUT")[1]?.body).toEqual({
      value: null,
    });
    expect(await screen.findByRole("button", { name: /Cửa hàng làm việc.*Tất cả cửa hàng/ })).toBeTruthy();
  });

  it("navigates back to panel home when the open page returns 403 or 404 after switching context", async () => {
    const user = userEvent.setup();
    let store: string | null = "quan-1";
    const choices: ContextChoices = {
      ...(fixture("context-choices") as ContextChoices),
      value: "quan-1",
    };

    const routes: Route[] = [
      (r) => {
        if (r.url.pathname === ENDPOINT && r.method === "GET") return json(choices);
        if (r.url.pathname === ENDPOINT && r.method === "PUT") {
          store = (r.body as { value: string | null }).value;
          return new Response(null, { status: 204 });
        }
        if (r.url.pathname === "/admin/_schema") {
          const page = r.url.searchParams.get("page") ?? "";
          if (page === "") return json(pageWithPicker("page.shop-dashboard"));
          if (page === "products/12/edit") {
            if (store === "quan-3") return json({ message: "Forbidden" }, 403);
            const editPage = pageWithPicker("page.shop-products-edit");
            return json({ ...editPage, page: { ...editPage.page, record_key: "12" } });
          }
        }
        return undefined;
      },
    ];

    const { router } = renderPanel("/admin/products/12/edit", routes, bootWithPicker());
    expect(await screen.findByRole("button", { name: "Lưu" })).toBeTruthy();

    await user.click(await screen.findByRole("button", { name: /Cửa hàng làm việc.*Tiệm bánh Quận 1/ }));
    await user.click(screen.getByRole("option", { name: /Tiệm bánh Quận 3/ }));

    await waitFor(() => expect(router.current()).toBe("/admin"));
  });

  it("shows an error toast and keeps the previous selection when PUT returns 422", async () => {
    const user = userEvent.setup();
    const choices: ContextChoices = {
      ...(fixture("context-choices") as ContextChoices),
      value: null,
    };
    const routes: Route[] = [
      (r) => {
        if (r.url.pathname === ENDPOINT && r.method === "GET") return json(choices);
        if (r.url.pathname === ENDPOINT && r.method === "PUT") {
          return json({ message: "Cửa hàng làm việc không hợp lệ." }, 422);
        }
        if (r.url.pathname === "/admin/_schema") return json(pageWithPicker("page.shop-dashboard"));
        return undefined;
      },
    ];

    renderPanel("/admin", routes, bootWithPicker());
    const pickerBtn = await screen.findByRole("button", { name: /Cửa hàng làm việc.*Tất cả cửa hàng/ });
    await user.click(pickerBtn);
    await user.click(screen.getByRole("option", { name: /Tiệm bánh Quận 1/ }));

    expect(await screen.findByText("Chưa đổi được ngữ cảnh làm việc")).toBeTruthy();
    expect(screen.getByText("Lựa chọn này không còn hợp lệ. Làm mới trang rồi thử lại.")).toBeTruthy();
    expect(screen.getByRole("button", { name: /Cửa hàng làm việc.*Tất cả cửa hàng/ })).toBeTruthy();
  });
});
