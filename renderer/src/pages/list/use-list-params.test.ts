import { describe, expect, it } from "vitest";
import { buildExportCsvParams } from "../../actions/export-csv";
import type { FilterQuery, SavedViewItem, Table } from "../../schema";
import {
  applySavedViewState,
  defaultFilters,
  hasMissingDefaultFilters,
  isListStateDirtyFromBaseline,
  listStateToSavedViewState,
  readListState,
  resetListFilters,
  selectPresetTab,
  setFilterRules,
  setPreviewKey,
  setTrashed,
  toRowsParams,
  writeListState,
} from "./use-list-params";

const table: Table = {
  columns: [
    { type: "text", name: "name", label: "Sản phẩm", sortable: true, searchable: true },
    { type: "money", name: "price", label: "Giá bán", currency: "VND", sortable: true },
    { type: "number", name: "stock", label: "Tồn kho" },
  ],
  filters: [
    { type: "select", name: "category_id", label: "Danh mục" },
    { type: "ternary", name: "visible", label: "Hiện" },
  ],
  default_sort: { column: "name", direction: "asc" },
};

const read = (query: string, t: Table = table) => readListState(new URLSearchParams(query), t);

describe("readListState", () => {
  it("defaults: default sort, page 1, table page size 25, no filters", () => {
    expect(read("")).toEqual({
      sort: { key: "name", dir: "asc" },
      page: 1,
      pageSize: 25,
      cursor: null,
      filters: {},
      q: "",
    });
  });

  it("reads every list parameter", () => {
    expect(read("q=banh+kem&sort=price&dir=desc&page=3&per_page=50&filter%5Bvisible%5D=false")).toEqual({
      sort: { key: "price", dir: "desc" },
      page: 3,
      pageSize: 50,
      cursor: null,
      filters: { visible: "false" },
      q: "banh kem",
    });
  });

  it("ignores unknown sort columns, page sizes, filters and bad pages", () => {
    const state = read("sort=stock&per_page=20&page=-2&filter%5Bsecret%5D=1&filter%5Bcategory_id%5D=");
    expect(state.sort).toEqual({ key: "name", dir: "asc" });
    expect(state.pageSize).toBe(25);
    expect(state.page).toBe(1);
    expect(state.filters).toEqual({});
  });

  it("uses the table page size and no sort when the table has none", () => {
    const state = read("", { ...table, per_page: 10, default_sort: undefined });
    expect(state.pageSize).toBe(10);
    expect(state.sort).toBeNull();
  });
});

describe("writeListState", () => {
  it("leaves defaults out of the URL", () => {
    expect(writeListState(read(""), table).toString()).toBe("");
  });

  it("round-trips a full state and keeps unrelated keys", () => {
    const query = "q=banh&sort=price&dir=desc&filter%5Bvisible%5D=true&per_page=100&page=2";
    const out = writeListState(read(query), table, new URLSearchParams("tab=x&page=9"));
    expect(out.get("tab")).toBe("x");
    expect(readListState(out, table)).toEqual(read(query));
  });

  it("maps the state to _rows parameters", () => {
    expect(toRowsParams(read("q=a&sort=price&dir=desc&page=2&filter%5Bvisible%5D=true"))).toEqual({
      page: 2,
      per_page: 25,
      sort: "price",
      dir: "desc",
      q: "a",
      filter: { visible: "true" },
    });
  });

  it("reads, writes and forwards trashed=with|only only when table.soft_deletes is enabled", () => {
    const softTable: Table = { ...table, soft_deletes: true };
    expect(read("trashed=only", table).trashed).toBeUndefined();
    expect(read("trashed=without", softTable).trashed).toBeUndefined();
    expect(read("trashed=bogus", softTable).trashed).toBeUndefined();

    const only = read("trashed=only&page=2", softTable);
    expect(only.trashed).toBe("only");
    expect(writeListState(only, softTable).toString()).toBe("trashed=only&page=2");
    expect(toRowsParams(only).trashed).toBe("only");

    const withTrashed = setTrashed(only, "with");
    expect(withTrashed.trashed).toBe("with");
    expect(withTrashed.page).toBe(1);
    expect(writeListState(withTrashed, softTable).toString()).toBe("trashed=with");
    expect(toRowsParams(withTrashed).trashed).toBe("with");

    const cleared = setTrashed(withTrashed, "");
    expect(cleared.trashed).toBeUndefined();
    expect(writeListState(cleared, softTable).toString()).toBe("");
    expect(toRowsParams(cleared).trashed).toBeUndefined();
  });
});

describe("filter defaults (SelectFilter.default and TernaryFilter.default)", () => {
  const defaultedTable: Table = {
    columns: [{ type: "text", name: "code", label: "Mã đơn", sortable: true, searchable: true }],
    filters: [
      {
        type: "select",
        name: "status",
        label: "Trạng thái",
        options: [
          { value: "pending", label: "Chờ xác nhận" },
          { value: "done", label: "Hoàn tất" },
        ],
        default: "pending",
      },
      {
        type: "ternary",
        name: "paid",
        label: "Thanh toán",
        default: false,
      },
      {
        type: "select",
        name: "channel",
        label: "Kênh",
        options: [{ value: "web", label: "Web" }],
      },
    ],
  };

  it("applies select and boolean-false ternary defaults when URL lacks filter[name]", () => {
    const params = new URLSearchParams("");
    expect(hasMissingDefaultFilters(params, defaultedTable)).toBe(true);
    const state = readListState(params, defaultedTable);
    expect(state.filters).toEqual({ status: "pending", paid: "false" });
    expect(defaultFilters(defaultedTable)).toEqual({ status: "pending", paid: "false" });
    expect(writeListState(state, defaultedTable).toString()).toBe("filter%5Bstatus%5D=pending&filter%5Bpaid%5D=false");
  });

  it("treats explicit empty filter[name]= as all and preserves it across reloads", () => {
    const cleared = read("filter%5Bstatus%5D=&filter%5Bpaid%5D=false", defaultedTable);
    expect(cleared.filters).toEqual({ paid: "false" });
    expect(hasMissingDefaultFilters(new URLSearchParams("filter%5Bstatus%5D=&filter%5Bpaid%5D=false"), defaultedTable)).toBe(
      false,
    );
    expect(writeListState(cleared, defaultedTable).toString()).toBe("filter%5Bstatus%5D=&filter%5Bpaid%5D=false");

    const bothCleared = read("filter%5Bstatus%5D=&filter%5Bpaid%5D=", defaultedTable);
    expect(bothCleared.filters).toEqual({});
    expect(writeListState(bothCleared, defaultedTable).toString()).toBe("filter%5Bstatus%5D=&filter%5Bpaid%5D=");
    expect(toRowsParams(bothCleared).filter).toEqual({});
  });

  it("keeps filters without default omitted from URL when empty and resets clear-all back to defaults", () => {
    const edited = read("q=1048&page=3&filter%5Bstatus%5D=done&filter%5Bpaid%5D=&filter%5Bchannel%5D=web", defaultedTable);
    const reset = resetListFilters(edited, defaultedTable);
    expect(reset.q).toBe("");
    expect(reset.page).toBe(1);
    expect(reset.filters).toEqual({ status: "pending", paid: "false" });
    expect(writeListState(reset, defaultedTable).toString()).toBe("filter%5Bstatus%5D=pending&filter%5Bpaid%5D=false");
  });
});

describe("DateRangeFilter and FilterQuery (?rules=)", () => {
  const advancedTable: Table = {
    columns: [
      { type: "text", name: "code", label: "Mã đơn", sortable: true, searchable: true },
      { type: "money", name: "total", label: "Tổng tiền", currency: "VND", sortable: true },
    ],
    filters: [
      {
        type: "date_range",
        name: "placed_at",
        label: "Ngày đặt",
        default_from: "2026-12-01",
        default_to: "2026-12-22",
        presets: true,
      },
    ],
    advanced_filters: [
      {
        name: "status",
        label: "Trạng thái",
        kind: "select",
        options: [
          { value: "new", label: "Mới" },
          { value: "paid", label: "Đã thanh toán" },
        ],
      },
      { name: "total", label: "Tổng tiền", kind: "money", currency: "VND" },
      { name: "placed_at", label: "Ngày đặt", kind: "date" },
      { name: "note", label: "Ghi chú", kind: "text" },
      { name: "priority", label: "Ưu tiên", kind: "boolean" },
    ],
  };

  it("materializes DateRangeFilter default_from..default_to and supports open-ended ranges", () => {
    const initial = readListState(new URLSearchParams(""), advancedTable);
    expect(initial.filters).toEqual({ placed_at: "2026-12-01..2026-12-22" });

    const openFrom = readListState(new URLSearchParams("filter[placed_at]=2026-12-10.."), advancedTable);
    expect(openFrom.filters).toEqual({ placed_at: "2026-12-10.." });
    expect(toRowsParams(openFrom).filter).toEqual({ placed_at: "2026-12-10.." });
  });

  it("round-trips valid FilterQuery rules through URL, _rows, and _export and clears on reset", () => {
    const query: FilterQuery = {
      match: "any",
      rules: [
        { field: "total", op: "between", value: 200000, value_to: 500000 },
        { field: "note", op: "is_empty" },
        { field: "status", op: "eq", value: "new" },
      ],
    };
    const base = readListState(new URLSearchParams("page=3"), advancedTable);
    const withRules = setFilterRules(base, query);
    expect(withRules.page).toBe(1);
    expect(withRules.rules).toEqual(query);

    const url = writeListState(withRules, advancedTable);
    expect(url.get("rules")).toBe(JSON.stringify(query));
    expect(readListState(url, advancedTable).rules).toEqual(query);
    expect(toRowsParams(withRules).rules).toBe(JSON.stringify(query));
    expect(buildExportCsvParams(withRules).rules).toBe(JSON.stringify(query));

    const reset = resetListFilters(withRules, advancedTable);
    expect(reset.rules).toBeUndefined();
    expect(writeListState(reset, advancedTable).has("rules")).toBe(false);
  });

  it("ignores unknown fields, invalid operators, inverted between ranges, >10 rules, and >2048-byte payloads", () => {
    const badCases = [
      JSON.stringify({ match: "all", rules: [{ field: "password", op: "eq", value: "x" }] }),
      JSON.stringify({ match: "all", rules: [{ field: "total", op: "contains", value: "100" }] }),
      JSON.stringify({ match: "all", rules: [{ field: "total", op: "between", value: 500, value_to: 100 }] }),
      JSON.stringify({ match: "all", rules: [{ field: "placed_at", op: "eq", value: "2026-02-30" }] }),
      JSON.stringify({ match: "all", rules: [{ field: "status", op: "eq", value: "bogus" }] }),
      JSON.stringify({ match: "all", rules: [{ field: "placed_at", op: "next_days", value: 0 }] }),
      JSON.stringify({ match: "all", rules: [{ field: "placed_at", op: "next_days", value: 3651 }] }),
      JSON.stringify({ match: "all", rules: [{ field: "placed_at", op: "today", value: "2026-12-24" }] }),
      JSON.stringify({ match: "all", rules: [{ field: "total", op: "past" }] }),
      JSON.stringify({
        match: "all",
        rules: Array.from({ length: 11 }, () => ({ field: "note", op: "is_empty" })),
      }),
      `${JSON.stringify({ match: "all", rules: [{ field: "note", op: "eq", value: "a" }] })}${" ".repeat(2050)}`,
    ];
    for (const raw of badCases) {
      const params = new URLSearchParams();
      params.set("rules", raw);
      expect(readListState(params, advancedTable).rules, raw).toBeUndefined();
    }
    // Also ignored when table does not declare advanced_filters.
    const noAdvParams = new URLSearchParams();
    noAdvParams.set("rules", JSON.stringify({ match: "all", rules: [{ field: "note", op: "is_empty" }] }));
    expect(readListState(noAdvParams, table).rules).toBeUndefined();
  });
});

describe("preset tabs & saved views URL + baseline helpers (schema 1.16)", () => {
  const shortcutsTable: Table = {
    ...table,
    advanced_filters: [{ name: "price", label: "Giá", kind: "money", currency: "VND" }],
    tabs: [
      { slug: "all", label: "Tất cả", badge: true, is_all: true },
      { slug: "pending", label: "Chờ xử lý", badge: true, badge_color: "warning" },
    ],
    default_tab: "all",
    saved_views: { can_share: true },
  };

  it("defaults to default_tab, omits default_tab from URL/_rows, and writes non-default ?tab=", () => {
    const initial = readListState(new URLSearchParams(""), shortcutsTable);
    expect(initial.tab).toBe("all");
    expect(writeListState(initial, shortcutsTable).toString()).toBe("");
    expect(toRowsParams(initial, shortcutsTable).tab).toBeUndefined();

    const switched = selectPresetTab({ ...initial, page: 3 }, shortcutsTable, "pending");
    expect(switched.tab).toBe("pending");
    expect(switched.page).toBe(1);
    expect(writeListState(switched, shortcutsTable).toString()).toBe("tab=pending");
    expect(toRowsParams(switched, shortcutsTable).tab).toBe("pending");
    expect(buildExportCsvParams(switched, undefined, shortcutsTable).tab).toBe("pending");
  });

  it("restores and captures SavedViewState and computes dirty status accurately", () => {
    const view: SavedViewItem = {
      id: "42",
      name: "Giá cao",
      is_shared: true,
      can_manage: true,
      state: {
        tab: "pending",
        q: "kem",
        filters: { visible: "true" },
        rules: { match: "all", rules: [{ field: "price", op: "gte", value: 100000 }] },
        sort: "price",
        dir: "desc",
      },
    };
    const base = readListState(new URLSearchParams("page=4"), shortcutsTable);
    const applied = applySavedViewState(base, shortcutsTable, view);
    expect(applied).toMatchObject({
      page: 1,
      tab: "pending",
      view: "42",
      q: "kem",
      filters: { visible: "true" },
      sort: { key: "price", dir: "desc" },
    });
    expect(isListStateDirtyFromBaseline(applied, shortcutsTable, view)).toBe(false);

    const modified = { ...applied, q: "kem dâu" };
    expect(isListStateDirtyFromBaseline(modified, shortcutsTable, view)).toBe(true);
    expect(listStateToSavedViewState(modified, shortcutsTable)).toEqual({
      tab: "pending",
      q: "kem dâu",
      filters: { visible: "true" },
      rules: view.state.rules,
      sort: "price",
      dir: "desc",
    });

    // Switching back to a preset tab exits the saved view and clears its filters.
    const backToAll = selectPresetTab(applied, shortcutsTable, "all");
    expect(backToAll.view).toBeUndefined();
    expect(backToAll.tab).toBe("all");
    expect(backToAll.q).toBe("");
    expect(backToAll.rules).toBeUndefined();
    expect(isListStateDirtyFromBaseline(backToAll, shortcutsTable, undefined)).toBe(false);
  });
});

describe("the order of a tab (schema 1.22)", () => {
  const tabbed: Table = {
    ...table,
    tabs: [
      { slug: "all", label: "Tất cả", is_all: true },
      { slug: "cheap", label: "Rẻ trước", default_sort: { column: "price", direction: "asc" } },
      { slug: "low", label: "Sắp hết", default_sort: { column: "stock", direction: "asc" } },
    ],
    default_tab: "all",
  };

  it("sorts by the open tab until the user sorts, and keeps that order out of the URL", () => {
    const all = read("", tabbed);
    expect(all.sort).toEqual({ key: "name", dir: "asc" });
    const cheap = selectPresetTab(all, tabbed, "cheap");
    expect(cheap.sort).toEqual({ key: "price", dir: "asc" });
    expect(writeListState(cheap, tabbed).toString()).toBe("tab=cheap");
    expect(read("tab=cheap", tabbed).sort).toEqual({ key: "price", dir: "asc" });
    expect(isListStateDirtyFromBaseline(cheap, tabbed, undefined)).toBe(false);
    expect(selectPresetTab(cheap, tabbed, "all").sort).toEqual({ key: "name", dir: "asc" });
  });

  it("keeps the column the user clicked, in the URL and on the next tab", () => {
    const clicked = { ...read("tab=cheap", tabbed), sort: { key: "name", dir: "asc" as const } };
    expect(writeListState(clicked, tabbed).toString()).toBe("tab=cheap&sort=name&dir=asc");
    expect(read("tab=cheap&sort=name&dir=asc", tabbed).sort).toEqual({ key: "name", dir: "asc" });
    expect(toRowsParams(clicked, tabbed)).toMatchObject({ tab: "cheap", sort: "name", dir: "asc" });
    const reversed = { ...clicked, sort: { key: "price", dir: "desc" as const } };
    expect(selectPresetTab(reversed, tabbed, "all").sort).toEqual({ key: "price", dir: "desc" });
  });

  it("saves and restores a view against the order of its tab", () => {
    const cheap = read("tab=cheap", tabbed);
    expect(listStateToSavedViewState(cheap, tabbed)).not.toHaveProperty("sort");
    const view: SavedViewItem = { id: "1", name: "Rẻ", is_shared: false, can_manage: true, state: { tab: "cheap" } };
    expect(applySavedViewState(read("", tabbed), tabbed, view).sort).toEqual({ key: "price", dir: "asc" });
  });

  it("leaves an order by a column without a header arrow to the server", () => {
    const low = read("tab=low", tabbed);
    expect(low.sort).toEqual({ key: "stock", dir: "asc" });
    expect(toRowsParams(low, tabbed)).toMatchObject({ tab: "low", sort: undefined, dir: undefined });
  });
});

describe("quick-view URL parameter (?preview=)", () => {
  const quickTable: Table = { ...table, quick_view: true, soft_deletes: true };

  it("ignores ?preview= when table.quick_view is off and rejects empty or overly long keys", () => {
    expect(read("preview=12", table).preview).toBeUndefined();
    expect(read("preview=", quickTable).preview).toBeUndefined();
    expect(read("preview=%20%20", quickTable).preview).toBeUndefined();
    expect(read(`preview=${"a".repeat(129)}`, quickTable).preview).toBeUndefined();
    expect(read(`preview=${"a".repeat(128)}`, quickTable).preview).toBe("a".repeat(128));
  });

  it("reads, writes, updates, and clears ?preview= while never forwarding it to _rows", () => {
    const opened = read("q=lan&page=2&preview=42", quickTable);
    expect(opened.preview).toBe("42");
    expect(writeListState(opened, quickTable).toString()).toBe("q=lan&preview=42&page=2");
    expect(toRowsParams(opened, quickTable)).not.toHaveProperty("preview");

    const next = setPreviewKey(opened, "43");
    expect(next.preview).toBe("43");
    expect(writeListState(next, quickTable).toString()).toBe("q=lan&preview=43&page=2");

    const closed = setPreviewKey(next, null);
    expect(closed.preview).toBeUndefined();
    expect(writeListState(closed, quickTable, new URLSearchParams("preview=43&page=2")).toString()).toBe(
      "q=lan&page=2",
    );

    expect(resetListFilters(opened, quickTable).preview).toBeUndefined();
    expect(setTrashed(opened, "only").preview).toBeUndefined();
    expect(
      setFilterRules(opened, { match: "all", rules: [{ field: "price", op: "gte", value: 100 }] }).preview,
    ).toBeUndefined();
  });
});
