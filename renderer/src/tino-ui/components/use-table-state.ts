// tino-ui 2.22.0 (44093aa). Không sửa tay: chạy sync
// Nguồn trạng thái của DataTable, một trong ba:
// - có `urlKey`: đọc/ghi query string qua adapter searchParams của TinoUIProvider (ghi bằng replace, Back đọc lại);
// - không có: bảng tự giữ.
// (Truyền `state` + `onStateChange` cho DataTable là kiểu thứ ba: app giữ.)
// Chế độ server: app gọi chính hook này với cùng tham số để lấy state gửi API, rồi truyền state xuống bảng.
import { useCallback, useMemo, useState } from "react";
import { useSearchParamsAdapter } from "../context/tino-ui-provider";
import { DEFAULT_TABLE_STATE, type Column, type TableState } from "./data-table-state";
import { readTableState, writeTableState, type UrlRules } from "./data-table-url";

export interface FilterChipGroup {
  /** Khoá lọc (trùng `key` của cột có filterValue ở chế độ client). */
  key: string;
  /** [giá trị, nhãn, số đếm?]; bỏ số đếm hoặc truyền `null`/`undefined` khi không có tổng; giá trị "" là "tất cả". */
  options: Array<[string, string, (number | null)?]>;
  /** Tên nhóm chip cho trình đọc màn hình (2.2.0); mặc định nhãn `filter` ("Lọc"). */
  label?: string;
}

export interface TableStateOptions<R> {
  columns: Column<R>[];
  filterChips?: FilterChipGroup;
  urlKey?: string;
  /** Tham số URL không tiền tố, bộ lọc đúng tên khoá (2.2.0): giữ link cũ của app, VD ?q=&kind=. */
  urlPlain?: boolean;
  defaults?: Partial<TableState>;
  pageSizes?: readonly number[];
}

export function tableUrlRules<R>(o: TableStateOptions<R>): UrlRules {
  return {
    sortKeys: o.columns.filter((c) => c.sortable).map((c) => c.key),
    filters: o.filterChips ? { [o.filterChips.key]: o.filterChips.options.map(([v]) => v).filter(Boolean) } : {},
    pageSizes: o.pageSizes,
    defaults: o.defaults,
    ...(o.urlPlain ? { plain: true } : {}),
  };
}

export function useTableState<R>(o: TableStateOptions<R>): [TableState, (next: TableState) => void] {
  const { params, setParams } = useSearchParamsAdapter();
  const [own, setOwn] = useState<TableState>(() => ({ ...DEFAULT_TABLE_STATE, ...o.defaults }));
  // Router của app (VD react-router trong startTransition) ghi URL chậm hơn một nhịp. Trong lúc đó giữ state vừa
  // đặt, gắn với `params` lúc đặt: khi params đổi (router đã ghi, hoặc Back) thì bỏ, đọc lại từ URL.
  const [pending, setPending] = useState<{ base: URLSearchParams; state: TableState; url: URLSearchParams } | null>(null);
  const { urlKey, defaults, urlPlain } = o;
  const rules = tableUrlRules(o);
  const filterKeys = Object.keys(rules.filters ?? {}).join(",");
  const rulesKey = JSON.stringify(rules);
  const fromUrl = useMemo(
    () => (urlKey === undefined ? null : readTableState(params, urlKey, JSON.parse(rulesKey) as UrlRules)),
    [params, urlKey, rulesKey],
  );
  const live = pending && pending.base === params ? pending : null;
  const set = useCallback(
    (next: TableState) => {
      if (urlKey === undefined) return setOwn(next);
      const plain = urlPlain ? { filterKeys: filterKeys.split(",").filter(Boolean) } : undefined;
      const url = writeTableState(next, urlKey, live ? live.url : params, defaults, plain);
      setPending({ base: params, state: next, url });
      setParams(url, { replace: true });
    },
    [urlKey, params, setParams, defaults, live, urlPlain, filterKeys],
  );
  return [live?.state ?? fromUrl ?? own, set];
}
