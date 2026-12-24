// tino-ui 2.24.1 (52c5a77). Không sửa tay: chạy sync
// Trạng thái của DataTable và các phép chuyển. Hợp đồng chốt ở 2.0.0: trong dòng 2.x chỉ thêm trường tuỳ chọn.
// Luật: đổi sắp xếp, lọc, ô tìm hay số dòng mỗi trang thì về trang 1 và bỏ con trỏ.
import type { ReactNode } from "react";

export type SortDir = "asc" | "desc";
export interface TableSort {
  key: string;
  dir: SortDir;
}

export interface TableState {
  sort: TableSort | null;
  /** Trang hiện tại, đếm từ 1 (phân trang theo trang). */
  page: number;
  pageSize: number;
  /** Con trỏ của trang hiện tại (phân trang theo con trỏ); null là trang đầu. */
  cursor: string | null;
  /** Bộ lọc theo khoá, VD { trang_thai: "chan" }. Giá trị rỗng là không lọc. */
  filters: Record<string, string>;
  q: string;
}

/** Số dòng mỗi trang chọn được (2.11.0: mặc định 20 dòng như khu khách Tino; trước là 25, 50, 100). */
export const PAGE_SIZES = [20, 50, 100] as const;

export const DEFAULT_TABLE_STATE: TableState = {
  sort: null,
  page: 1,
  pageSize: 20,
  cursor: null,
  filters: {},
  q: "",
};

export interface Column<R> {
  key: string;
  header: ReactNode;
  cell: (row: R) => ReactNode;
  /** Có thì cột sắp xếp được. Chế độ client: giá trị để so; chế độ server: chỉ cần `true`. */
  sortable?: boolean | ((row: R) => string | number);
  /** Chữ của hàng để ô tìm (chế độ client) so khớp, không phân biệt hoa thường và dấu. */
  searchText?: (row: R) => string;
  /** Giá trị của hàng cho bộ lọc có cùng `key` (chế độ client). */
  filterValue?: (row: R) => string;
  align?: "left" | "right" | "center";
  /** Bề rộng cột, VD "160px" hoặc "20%". */
  width?: string;
  /** Ẩn cột phụ dưới khổ: "wide" (≤1535), "desk" (≤1024) hoặc "md" (≤767). */
  hideBelow?: "wide" | "desk" | "md";
  /** Cột chính chiếm phần bề rộng còn lại và cắt chữ dài bằng "…" (thay vì làm bảng cuộn ngang ở khổ hẹp). */
  grow?: boolean;
  /** (2.10.0) Cột số: mặc định căn phải, `tabular-nums` và dùng font giao diện (`font-sans`). */
  numeric?: boolean;
  /** (2.10.0) Cột mã (IP, khoá API, token, mã định danh): dùng `font-mono` và `tabular-nums`. */
  mono?: boolean;
  /** (2.10.0) Dòng phụ 13 px `ink-3`, cắt 1 dòng ngay dưới nội dung ô (dùng cho ô chính ở cột đầu). */
  sub?: (row: R) => ReactNode;
  /** (2.12.0) Cho phép dòng phụ (`sub`) xuống dòng thay vì cắt 1 dòng (`truncate`), ví dụ khi kèm nhãn trạng thái hoặc
   *  ghi chú ngắn ở màn hẹp. Mặc định `false`. */
  subWrap?: boolean;
  /** (2.11.0) Cho chữ trong ô xuống dòng. Mặc định: cột đầu (ô chính) xuống dòng được, mọi cột khác giữ một dòng
   *  (nhãn trạng thái, gói, số, tiền, ngày, nút). Đặt `true` cho cột chữ dài như mô tả, lý do. */
  wrap?: boolean;
  /** (2.11.0) Bề rộng tối thiểu của cột, VD "140px", để cột không bị ép hẹp khi bảng đông cột. */
  minWidth?: string;
  /** (2.14.0) Bề rộng tối đa của cột chữ dài, VD "220px": mặc định giữ một dòng, cắt bằng "…"; kèm `wrap: true` thì
   *  xuống tối đa 2 dòng (`line-clamp-2`); tự gắn `title` khi `cell` trả về chuỗi. */
  maxWidth?: string;
  /** (2.11.0) Phần đứng trước nội dung ô, thường là ô icon 40 px (`<IconTile size={40} … />`) ở cột đầu. */
  lead?: (row: R) => ReactNode;
  /** (2.11.0) Chế độ thẻ (`mobile="cards"`, ≤ 767 px): hiện tên cột phía trên giá trị. Mặc định `true`; đặt `false`
   *  cho cột tự rõ nghĩa như nhãn trạng thái. */
  cardLabel?: boolean;
}

const reset = (s: TableState): TableState => ({ ...s, page: 1, cursor: null });

/** Bấm tiêu đề cột: chưa sắp xếp → tăng dần → giảm dần → bỏ sắp xếp.
 *  `required` (2.2.0): luôn có sắp xếp, chỉ đổi tăng ↔ giảm (API luôn trả theo một cột). */
export function toggleSort(s: TableState, key: string, required = false): TableState {
  const cur = s.sort?.key === key ? s.sort.dir : null;
  const sort: TableSort | null =
    cur === null ? { key, dir: "asc" } : cur === "asc" ? { key, dir: "desc" } : required ? { key, dir: "asc" } : null;
  return reset({ ...s, sort });
}

export function setFilter(s: TableState, key: string, value: string): TableState {
  const filters = { ...s.filters };
  if (value) filters[key] = value;
  else delete filters[key];
  return reset({ ...s, filters });
}

export const setQuery = (s: TableState, q: string): TableState => reset({ ...s, q });
export const setPageSize = (s: TableState, pageSize: number): TableState => reset({ ...s, pageSize });
export const setPage = (s: TableState, page: number): TableState => ({ ...s, page: Math.max(1, Math.floor(page)) });
export const setCursor = (s: TableState, cursor: string | null): TableState => ({ ...s, cursor });

/** Đổi khi lọc hoặc tìm đổi: chọn hàng bị xoá khi chữ ký này đổi. */
export const filterSignature = (s: TableState): string =>
  JSON.stringify([s.q.trim(), Object.entries(s.filters).sort(([a], [b]) => a.localeCompare(b))]);

/** Chữ thường, bỏ dấu tiếng Việt (đ → d), để tìm "ha noi" ra "Hà Nội". */
export function fold(text: string): string {
  return text.normalize("NFD").replace(/\p{M}/gu, "").replace(/đ/g, "d").replace(/Đ/g, "d").toLowerCase();
}

const compare = (a: string | number, b: string | number) =>
  typeof a === "number" && typeof b === "number" ? a - b : String(a).localeCompare(String(b), "vi", { numeric: true });

/** Chế độ client: lọc, tìm, sắp xếp, cắt trang. Trả hàng của trang và tổng số hàng sau lọc.
 *  Tìm theo từng từ (2.3.0): tách theo khoảng trắng, mọi từ đều phải có trong `searchText` của một cột bất kỳ của hàng
 *  (thứ tự không quan trọng), so không dấu: "noi ha" ra "Hà Nội", "tiem vn" ra "tiembanhxinh.vn". */
export function applyClient<R>(rows: readonly R[], columns: Column<R>[], s: TableState): { rows: R[]; total: number } {
  const words = fold(s.q).split(/\s+/).filter(Boolean);
  const searchable = columns.filter((c) => c.searchText);
  let out = rows.filter((row) => {
    for (const [key, value] of Object.entries(s.filters)) {
      const col = columns.find((c) => c.key === key);
      if (col?.filterValue && col.filterValue(row) !== value) return false;
    }
    if (words.length === 0) return true;
    const texts = searchable.map((c) => fold(c.searchText?.(row) ?? ""));
    return words.every((w) => texts.some((t) => t.includes(w)));
  });
  const col = s.sort ? columns.find((c) => c.key === s.sort?.key) : undefined;
  const by = typeof col?.sortable === "function" ? col.sortable : null;
  if (by && s.sort) {
    const sign = s.sort.dir === "asc" ? 1 : -1;
    out = [...out].sort((a, b) => sign * compare(by(a), by(b)));
  }
  const total = out.length;
  // Trang vượt số trang (xoá hàng, link cũ) thì về trang cuối, khớp với Pagination.
  const start = (Math.min(s.page, pageCount(total, s.pageSize)) - 1) * s.pageSize;
  return { rows: out.slice(start, start + s.pageSize), total };
}

/** Số trang (ít nhất 1). */
export const pageCount = (total: number, pageSize: number): number => Math.max(1, Math.ceil(total / pageSize));

/** (2.11.0) Tiền Việt Nam kiểu Tino: "1.250.000 đ" (dấu chấm ngăn nghìn, khoảng trắng không ngắt dòng trước "đ").
 *  Dùng trong cột `numeric` để số căn phải thẳng hàng. */
export function formatVnd(amount: number): string {
  return `${Math.round(amount).toLocaleString("vi-VN")}\u00a0đ`;
}
