// Tests for reorderable ListPage and RelationTable (`Table.reorderable`, schema v1.8):
// - Shows drag handles only when all 4 conditions hold (no search, no filter incl. default, no sort, all rows on 1 page <= 200)
// - Hides handle on rows without `_can.update`
// - Shows exact reason hint when blocked (filters/search/sort vs paginated vs > 200 rows)
// - Row menu includes "Chuyển lên" / "Chuyển xuống"
// - Optimistically swaps rows, sends ALL keys to POST _reorder, refreshes _rows on 204, reverts & toasts on 422,
//   and prevents concurrent _reorder requests while one is in flight.
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import type { Page, Rows } from "../../schema";
import { fixture, json, renderPanel, type Route } from "../../test-utils/render-panel";

function categoryRows(overrides: Partial<Rows> = {}): Rows {
  return {
    current_page: 1,
    last_page: 1,
    per_page: 25,
    from: 1,
    to: 3,
    total: 3,
    data: [
      { _key: "1", _can: { update: true, delete: true }, name: "Bánh kem", slug: "banh-kem" },
      { _key: "2", _can: { update: true, delete: true }, name: "Bánh mì", slug: "banh-mi" },
      { _key: "3", _can: { update: false, delete: false }, name: "Bánh ngọt", slug: "banh-ngot" },
    ],
    ...overrides,
  };
}

function categoriesRoutes(rowsData: Rows | (() => Rows), extra: Route[] = []): Route[] {
  const page = fixture("page.shop-categories-reorderable") as Page;
  return [
    (req) => {
      if (req.url.pathname === "/admin/_schema" && req.url.searchParams.get("page") === "categories") {
        return json(page);
      }
      if (req.method === "GET" && req.url.pathname === "/admin/_rows/categories") {
        return json(typeof rowsData === "function" ? rowsData() : rowsData);
      }
      return undefined;
    },
    ...extra,
  ];
}

describe("reorderable ListPage", () => {
  it("shows drag handles for updatable rows, hides handle when _can.update is false, sends all keys on reorder and refreshes on 204", async () => {
    const user = userEvent.setup();
    let current = categoryRows();
    const reorderRoute: Route = (req) => {
      if (req.method === "POST" && req.url.pathname === "/admin/_records/categories/_reorder") {
        const body = req.body as { keys: string[] };
        const byKey = new Map(current.data.map((r) => [r._key, r]));
        current = { ...current, data: body.keys.map((k) => byKey.get(k)!) };
        return new Response(null, { status: 204 });
      }
      return undefined;
    };

    const { sent } = renderPanel("/admin/categories", categoriesRoutes(() => current, [reorderRoute]));
    const firstHandle = await screen.findByRole("button", { name: "Sắp xếp mục 1: Bánh kem" });
    expect(screen.getByRole("button", { name: "Sắp xếp mục 2: Bánh mì" })).toBeTruthy();
    // Row 3 has `_can.update: false`, so it has no drag handle.
    expect(screen.queryByRole("button", { name: /Bánh ngọt/ })).toBeNull();

    // Move row 1 down via keyboard Space → ArrowDown → Enter.
    firstHandle.focus();
    await user.keyboard(" {ArrowDown}{Enter}");

    await waitFor(() => {
      expect(sent("POST", "_records/categories/_reorder")).toHaveLength(1);
    });
    expect(sent("POST", "_records/categories/_reorder")[0]?.body).toEqual({
      keys: ["2", "1", "3"],
    });
    // `_rows` was refreshed after 204.
    await waitFor(() => {
      expect(sent("GET", "_rows/categories").length).toBeGreaterThanOrEqual(2);
    });
  });

  it("reverts order and shows the server's 422 message in a toast when _reorder fails", async () => {
    const user = userEvent.setup();
    const failRoute: Route = (req) => {
      if (req.method === "POST" && req.url.pathname === "/admin/_records/categories/_reorder") {
        return json(
          {
            message: "Validation failed.",
            errors: { keys: ["Danh sách đã thay đổi, hãy tải lại trang."] },
          },
          422,
        );
      }
      return undefined;
    };

    renderPanel("/admin/categories", categoriesRoutes(categoryRows(), [failRoute]));
    await screen.findByRole("button", { name: "Sắp xếp mục 1: Bánh kem" });

    // Open row 1 action menu and click "Chuyển xuống".
    await user.click(screen.getByRole("button", { name: "Thao tác cho Bánh kem" }));
    const moveDown = await screen.findByRole("menuitem", { name: "Chuyển xuống" });
    await user.click(moveDown);

    // Server error message appears in toast and row 1 returns to position 1.
    expect(await screen.findByText("Danh sách đã thay đổi, hãy tải lại trang.")).toBeTruthy();
    await waitFor(() => {
      expect(screen.getByRole("button", { name: "Sắp xếp mục 1: Bánh kem" })).toBeTruthy();
    });
  });

  it("does not send a second _reorder request while a previous reorder is still in flight", async () => {
    const user = userEvent.setup();
    let resolveReorder!: (res: Response) => void;
    let reorderCalls = 0;
    const slowRoute: Route = (req) => {
      if (req.method === "POST" && req.url.pathname === "/admin/_records/categories/_reorder") {
        reorderCalls++;
        return new Promise<Response>((resolve) => {
          resolveReorder = resolve;
        }) as unknown as Response;
      }
      return undefined;
    };

    renderPanel("/admin/categories", categoriesRoutes(categoryRows(), [slowRoute]));
    const firstHandle = await screen.findByRole("button", { name: "Sắp xếp mục 1: Bánh kem" });
    firstHandle.focus();
    await user.keyboard(" {ArrowDown}{Enter}");

    await waitFor(() => {
      expect(reorderCalls).toBe(1);
    });

    // While in flight, drag handles are disabled and cannot initiate another request.
    const movedHandle = screen.getByRole("button", { name: "Sắp xếp mục 2: Bánh kem" }) as HTMLButtonElement;
    expect(movedHandle.disabled).toBe(true);
    movedHandle.focus();
    await user.keyboard(" {ArrowUp}{Enter}");
    expect(reorderCalls).toBe(1);

    resolveReorder(new Response(null, { status: 204 }));
    await waitFor(() => {
      expect(movedHandle.disabled).toBe(false);
    });
  });

  it("hides handles and shows exact hints on search, filter, sort, multiple pages, and > 200 rows", async () => {
    // 1. Active sort on URL -> hides handles and shows filter/sort hint.
    const rSort = renderPanel("/admin/categories?sort=name&dir=asc", categoriesRoutes(categoryRows()));
    expect(await screen.findByText("Bỏ tìm kiếm, bộ lọc và sắp xếp để đổi thứ tự.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /^Sắp xếp mục/ })).toBeNull();
    rSort.unmount();

    // 2. Active search -> hides handles and shows filter/sort hint.
    const rSearch = renderPanel("/admin/categories?q=banh", categoriesRoutes(categoryRows()));
    expect(await screen.findByText("Bỏ tìm kiếm, bộ lọc và sắp xếp để đổi thứ tự.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /^Sắp xếp mục/ })).toBeNull();
    rSearch.unmount();

    // 3. Active default filter -> hides handles and shows filter/sort hint.
    const basePage = fixture("page.shop-categories-reorderable") as Page;
    const filteredPage: Page = {
      ...basePage,
      table: {
        ...basePage.table!,
        filters: [{ type: "ternary", name: "active", label: "Đang bật", default: true }],
      },
    };
    const rFilter = renderPanel("/admin/categories", [
      (req) => {
        if (req.url.pathname === "/admin/_schema") return json(filteredPage);
        if (req.url.pathname === "/admin/_rows/categories") return json(categoryRows());
        return undefined;
      },
    ]);
    expect(await screen.findByText("Bỏ tìm kiếm, bộ lọc và sắp xếp để đổi thứ tự.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /^Sắp xếp mục/ })).toBeNull();
    rFilter.unmount();

    // 4. Multiple pages (total > visibleCount, <= 200) -> paginated hint.
    const rPaged = renderPanel(
      "/admin/categories",
      categoriesRoutes(categoryRows({ total: 30, last_page: 2, per_page: 25 })),
    );
    expect(await screen.findByText("Chỉ đổi thứ tự được khi mọi dòng nằm trên cùng một trang.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /^Sắp xếp mục/ })).toBeNull();
    rPaged.unmount();

    // 5. Over 200 rows -> too many rows hint.
    const rTooMany = renderPanel(
      "/admin/categories",
      categoriesRoutes(categoryRows({ total: 205, last_page: 9, per_page: 25 })),
    );
    expect(await screen.findByText("Danh sách có hơn 200 dòng nên không thể đổi thứ tự.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /^Sắp xếp mục/ })).toBeNull();
    rTooMany.unmount();
  });
});

describe("reorderable RelationTable (has_many)", () => {
  it("posts all keys to POST _relations/{resource}/{key}/{relation}/_reorder and reverts on 422", async () => {
    const user = userEvent.setup();
    const base = fixture("page.shop-customer-relations") as Page;
    const rel = base.relations![0]!;
    const page: Page = {
      ...base,
      relations: [
        {
          ...rel,
          table: {
            ...rel.table,
            default_sort: undefined,
            reorderable: true,
          },
        },
      ],
    };
    const relRows: Rows = {
      current_page: 1,
      last_page: 1,
      per_page: 10,
      from: 1,
      to: 2,
      total: 2,
      data: [
        { _key: "10", _can: { update: true, delete: false }, code: "DH-10", total: 100000 },
        { _key: "11", _can: { update: true, delete: false }, code: "DH-11", total: 200000 },
      ],
    };

    const { sent } = renderPanel("/admin/customers/1/edit", [
      (req) => {
        if (req.url.pathname === "/admin/_schema" && req.url.searchParams.get("page") === "customers/1/edit") {
          return json(page);
        }
        if (req.method === "GET" && req.url.pathname === "/admin/_records/customers/1") {
          return json({ key: "1", data: { name: "Lan" }, can: { update: true, delete: false } });
        }
        if (req.method === "GET" && req.url.pathname === "/admin/_relations/customers/1/orders/_rows") {
          return json(relRows);
        }
        if (req.method === "POST" && req.url.pathname === "/admin/_relations/customers/1/orders/_reorder") {
          return json({ message: "Validation failed.", errors: { keys: ["Thứ tự đơn hàng đã thay đổi."] } }, 422);
        }
        return undefined;
      },
    ]);

    const handle = await screen.findByRole("button", { name: "Sắp xếp mục 1: DH-10" });
    handle.focus();
    await user.keyboard(" {ArrowDown}{Enter}");

    await waitFor(() => {
      expect(sent("POST", "_relations/customers/1/orders/_reorder")).toHaveLength(1);
    });
    expect(sent("POST", "_relations/customers/1/orders/_reorder")[0]?.body).toEqual({ keys: ["11", "10"] });
    expect(await screen.findByText("Thứ tự đơn hàng đã thay đổi.")).toBeTruthy();

    // Order reverted to DH-10 first.
    const table = screen.getByRole("table", { name: rel.title });
    expect(within(table).getByRole("button", { name: "Sắp xếp mục 1: DH-10" })).toBeTruthy();
  });
});
