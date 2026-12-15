import { describe, expect, it } from "vitest";
import type { Table } from "../../schema";
import { readListState, setTrashed, toRowsParams, writeListState } from "./use-list-params";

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
