// tino-ui 2.12.0 (b5a9cca). Không sửa tay: chạy sync
// Trạng thái DataTable ⇄ query string, để tải lại trang, gửi link hay bấm Back đều ra đúng các hàng đó.
// Tên tham số có tiền tố `<urlKey>_` để hai bảng trên một trang không đè nhau:
//   <p>sort=-created (giảm dần) · <p>page=3 · <p>size=50 · <p>cursor=… · <p>q=… · <p>f_<khoá lọc>=…
// `plain` (2.2.0, giữ link cũ của app): không tiền tố nào, bộ lọc dùng đúng tên khoá:
//   sort · page · size · cursor · q · <khoá lọc> (VD ?kind=block). Chỉ một bảng mỗi trang dùng kiểu này.
// Giá trị mặc định không ghi lên URL. Giá trị URL không hợp lệ (cột không sắp xếp được, số trang hỏng,
// số dòng ngoài danh sách, giá trị lọc lạ) thì bỏ qua, dùng mặc định.
import { DEFAULT_TABLE_STATE, PAGE_SIZES, type TableState } from "./data-table-state";

export interface UrlRules {
  /** Khoá các cột sắp xếp được. */
  sortKeys: readonly string[];
  /** Khoá lọc và các giá trị hợp lệ; null là chấp nhận mọi giá trị. */
  filters?: Readonly<Record<string, readonly string[] | null>>;
  pageSizes?: readonly number[];
  defaults?: Partial<TableState>;
  /** Tên tham số không tiền tố (2.2.0). */
  plain?: boolean;
}

const names = (urlKey: string, plain = false) => {
  const p = urlKey && !plain ? `${urlKey}_` : "";
  return { sort: `${p}sort`, page: `${p}page`, size: `${p}size`, cursor: `${p}cursor`, q: `${p}q`, filter: plain ? "" : `${p}f_` };
};

export function readTableState(params: URLSearchParams, urlKey: string, rules: UrlRules): TableState {
  const n = names(urlKey, rules.plain);
  const fixed = [n.sort, n.page, n.size, n.cursor, n.q];
  const base: TableState = { ...DEFAULT_TABLE_STATE, ...rules.defaults };
  const state: TableState = { ...base, filters: { ...base.filters } };

  // Tham số có mặt mà rỗng nghĩa là người dùng đã bỏ giá trị mặc định (không sắp xếp, không lọc).
  const sort = params.get(n.sort);
  if (sort === "") state.sort = null;
  else if (sort) {
    const desc = sort.startsWith("-");
    const key = desc ? sort.slice(1) : sort;
    if (rules.sortKeys.includes(key)) state.sort = { key, dir: desc ? "desc" : "asc" };
  }
  const page = Number(params.get(n.page));
  if (Number.isInteger(page) && page >= 1) state.page = page;
  const size = Number(params.get(n.size));
  if ((rules.pageSizes ?? PAGE_SIZES).includes(size)) state.pageSize = size;
  const cursor = params.get(n.cursor);
  if (cursor) state.cursor = cursor;
  const q = params.get(n.q);
  if (q !== null) state.q = q;

  for (const [name, value] of params) {
    // Kiểu plain: mọi tham số khác tên cố định đều có thể là khoá lọc; khoá lạ bị rules.filters loại.
    if (!name.startsWith(n.filter) || fixed.includes(name)) continue;
    const key = name.slice(n.filter.length);
    // hasOwn: khoá như "constructor", "__proto__" trong URL không được tra lên prototype.
    if (!rules.filters || !Object.hasOwn(rules.filters, key)) continue;
    const allowed = rules.filters[key];
    if (value === "") delete state.filters[key];
    else if (allowed === null || allowed?.includes(value)) state.filters[key] = value;
  }
  return state;
}

export function writeTableState(
  state: TableState,
  urlKey: string,
  base: URLSearchParams,
  defaults: Partial<TableState> = {},
  /** Kiểu plain (2.2.0): `filterKeys` là các khoá lọc của bảng, chỉ những tham số này bị ghi đè. */
  plain?: { filterKeys: readonly string[] },
): URLSearchParams {
  const n = names(urlKey, Boolean(plain));
  const d: TableState = { ...DEFAULT_TABLE_STATE, ...defaults };
  const out = new URLSearchParams(base);
  const ownFilter = (name: string) => (plain ? plain.filterKeys.includes(name) : name.startsWith(n.filter));
  for (const name of [...out.keys()]) {
    if ([n.sort, n.page, n.size, n.cursor, n.q].includes(name) || ownFilter(name)) out.delete(name);
  }
  // Chỉ ghi giá trị khác mặc định; khác mặc định mà rỗng thì ghi rỗng để đọc lại đúng.
  const sortText = (s: TableState["sort"]) => (s ? `${s.dir === "desc" ? "-" : ""}${s.key}` : "");
  if (sortText(state.sort) !== sortText(d.sort)) out.set(n.sort, sortText(state.sort));
  if (state.page !== d.page) out.set(n.page, String(state.page));
  if (state.pageSize !== d.pageSize) out.set(n.size, String(state.pageSize));
  if (state.cursor) out.set(n.cursor, state.cursor);
  if (state.q !== d.q) out.set(n.q, state.q);
  const keys = [...new Set([...Object.keys(d.filters), ...Object.keys(state.filters)])].sort();
  for (const key of keys) {
    const value = state.filters[key] ?? "";
    if (value !== (d.filters[key] ?? "")) out.set(`${n.filter}${key}`, value);
  }
  return out;
}
