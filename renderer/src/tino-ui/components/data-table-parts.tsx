// tino-ui 2.24.1 (52c5a77). Không sửa tay: chạy sync
// Phần của DataTable: ô tiêu đề sắp xếp được, thanh công cụ, thanh chọn hàng loạt, hàng khung xương, nút icon của hàng.
// 2.11.0 theo `.kh-tbl` của khu khách Tino: đầu bảng chữ 11 px viết hoa giãn chữ, ô đệm 14 / 16 px (ô đầu và ô cuối
// 20 px), cột ngắn giữ một dòng.
import { ArrowDown, ArrowUp, ChevronsUpDown } from "lucide-react";
import { useEffect, useRef, type ButtonHTMLAttributes, type CSSProperties, type ReactNode } from "react";
import { useLabels, useTinoLink } from "../context/tino-ui-provider";
import { Button } from "./button";
import { FilterChips, SearchBox } from "./controls";
import { PAGE_SIZES, setCursor, setPage, setPageSize, type Column, type TableState } from "./data-table-state";
import { Skeleton } from "./feedback";
import { Pagination } from "./pagination";
import type { FilterChipGroup } from "./use-table-state";
import { cx, FOCUS_RING } from "./utils";

/** Bề rộng của cột grow: phần còn lại sau các cột đặt `width` theo %; null là bảng không có cột grow. */
export function growWidth<R>(columns: Column<R>[]): string | null {
  if (!columns.some((c) => c.grow)) return null;
  const pct = columns
    .filter((c) => !c.grow && c.width?.trim().endsWith("%"))
    .reduce((sum, c) => sum + (Number.parseFloat(c.width ?? "") || 0), 0);
  return `${Math.max(0, 100 - pct)}%`;
}

// Bảng có cột grow (2.2.0, sửa lỗi 2.1.0): cột grow chỉ lấy phần còn thừa. Bảng tự động co mọi cột khác về
// min-content khi một cột rộng 100%, nên: cột đặt `width` cố định có thêm `min-width` (Chromium tôn trọng ở ô bảng),
// cột đặt `width` theo % được trừ khỏi bề rộng cột grow.
// Xuống dòng (2.11.0): ô chính (cột đầu) xuống dòng được, mọi cột khác giữ một dòng trừ khi `wrap: true`; nhờ vậy
// cột ngắn (nhãn trạng thái, gói, số, tiền, ngày, nút) không bị bẻ đôi còn cột chính lấy phần còn lại.
export const cellClass = <R,>(c: Column<R>, body = false, primary = false, embedded = false) => {
  const align = c.align ?? (c.numeric ? "right" : "left");
  return cx(
    "px-4 align-middle",
    embedded ? "first:pl-0 last:pr-0" : "first:pl-5 last:pr-5",
    align === "right" ? "text-right" : align === "center" ? "text-center" : "text-left",
    c.hideBelow === "wide" && "max-2xl:hidden",
    c.hideBelow === "desk" && "max-desk:hidden",
    c.hideBelow === "md" && "max-md:hidden",
    c.grow && "max-w-0",
    !(c.wrap ?? (body && primary)) && "whitespace-nowrap",
    body && (c.mono ? "font-mono tabular-nums" : c.numeric || align === "right" ? "font-sans tabular-nums" : "font-sans"),
    body && primary && !c.mono && !c.numeric && "text-ink [&_a]:font-semibold [&_a]:text-ink [&_a]:no-underline [&_a:hover]:underline",
  );
};

/** Style bề rộng của ô tiêu đề (và ô cột grow): `grow` là growWidth(columns) (null khi bảng không có cột grow). */
export function cellStyle<R>(c: Column<R>, grow: string | null, header: boolean): CSSProperties | undefined {
  // Cột grow giữ sàn tối thiểu 120 px ở đầu cột khi app không đặt minWidth để không bị ép về 0 px làm chồng chữ tiêu đề.
  if (c.grow && grow) return header ? { width: grow, minWidth: c.minWidth ?? "120px" } : { width: grow };
  if (!header || (!c.width && !c.minWidth)) return undefined;
  if (!c.width) return { minWidth: c.minWidth };
  const fixed = grow !== null && !c.width.trim().endsWith("%");
  return { width: c.width, ...(c.minWidth ? { minWidth: c.minWidth } : fixed ? { minWidth: c.width } : {}) };
}

/** Style giới hạn bề rộng nội dung cho cột đặt `maxWidth` (2.14.0). Khi kèm `wrap: true`, dùng `width: max-content`
 *  kẹp bởi `maxWidth` để cột giữ bề rộng tự nhiên tới ngưỡng (tối đa 2 dòng) mà không bị cột `grow` ép xuống một từ. */
export function maxWidthStyle<R>(c: Column<R>): CSSProperties | undefined {
  if (!c.maxWidth) return undefined;
  return c.wrap ? { width: "max-content", maxWidth: c.maxWidth } : { maxWidth: c.maxWidth };
}

export function HeaderCell<R>({
  column,
  sort,
  onSort,
  grow = null,
  embedded = false,
}: {
  column: Column<R>;
  sort: TableState["sort"];
  onSort: () => void;
  grow?: string | null;
  embedded?: boolean;
}) {
  const labels = useLabels();
  const dir = sort?.key === column.key ? sort.dir : null;
  const Icon = dir === "asc" ? ArrowUp : dir === "desc" ? ArrowDown : ChevronsUpDown;
  return (
    <th
      scope="col"
      aria-sort={column.sortable ? (dir === "asc" ? "ascending" : dir === "desc" ? "descending" : "none") : undefined}
      className={cx(
        cellClass(column, false, false, embedded),
        // Đầu cột kiểu Tino: 11 px đậm, viết hoa, giãn chữ 0,06 em, màu ink-3, không xuống dòng.
        "py-2 text-[11px] leading-4 font-semibold tracking-[0.06em] whitespace-nowrap text-ink-3 uppercase",
      )}
      style={cellStyle(column, grow, true)}
    >
      {column.sortable ? (
        <button
          type="button"
          onClick={onSort}
          className={cx("-mx-1 inline-flex items-center gap-1 rounded-md px-1 uppercase hover:text-ink", dir && "text-ink", FOCUS_RING)}
        >
          {column.header}
          <Icon aria-hidden="true" className={cx("size-3", !dir && "opacity-50")} strokeWidth={2.4} />
          {dir && <span className="sr-only">{dir === "asc" ? labels.sortAsc : labels.sortDesc}</span>}
        </button>
      ) : (
        column.header
      )}
    </th>
  );
}

export interface ToolbarProps {
  title?: ReactNode;
  sub?: ReactNode;
  filterChips?: FilterChipGroup;
  filterValue: string;
  onFilter: (value: string) => void;
  search?: { placeholder: string; delay?: number };
  q: string;
  onQuery: (q: string) => void;
  /** Mili giây chờ trước khi đẩy chữ lên state (khi state nằm trên URL); 0 là đẩy ngay. */
  searchDelay?: number;
  actions?: ReactNode;
  embedded?: boolean;
}

/** Thanh công cụ của bảng. Có `title`: đầu thẻ (tiêu đề + nút cùng hàng, ô tìm và viên lọc hàng dưới). Không có
 *  `title` (2.11.0, như `.kh-tools` của Tino): hàng lọc nằm ngoài thẻ, phía trên, cách bảng 12 px. Ô tìm luôn đứng đầu. */
export function Toolbar({
  title,
  sub,
  filterChips,
  filterValue,
  onFilter,
  search,
  q,
  onQuery,
  searchDelay = 0,
  actions,
  embedded = false,
}: ToolbarProps) {
  if (!title && !filterChips && !search && !actions) return null;
  const tools = (search || filterChips) && (
    <>
      {search && <TableSearch q={q} onQuery={onQuery} placeholder={search.placeholder} delay={searchDelay} />}
      {filterChips && (
        <FilterChips
          value={filterValue}
          options={filterChips.options}
          onChange={onFilter}
          label={filterChips.label}
          surface={title || embedded ? "panel" : "canvas"}
          className="max-md:w-full"
        />
      )}
    </>
  );
  if (!title) {
    return (
      <div className="mb-3 flex flex-wrap items-center gap-2.5">
        {tools}
        {actions && <div className="ml-auto flex shrink-0 items-center gap-2">{actions}</div>}
      </div>
    );
  }
  return (
    <header className={cx("flex flex-wrap items-center gap-x-4 gap-y-3", embedded ? "px-0 pt-0 pb-3.5" : "px-5 pt-4 pb-3.5")}>
      {/* grow basis-60: khối tiêu đề giữ bề rộng tối thiểu 240 px để nút xuống dòng dưới khi chật (390 px), không ép mô tả. */}
      <h2 className="min-w-0 grow basis-60 text-base font-[650] tracking-[-0.01em]">
        {title}
        {sub && <small className="mt-px block text-[12.5px] font-normal tracking-normal text-ink-3">{sub}</small>}
      </h2>
      {actions && <div className="flex shrink-0 items-center gap-2">{actions}</div>}
      {/* min-w-0 (2.11.2): hàng viên lọc dài thì cuộn ngang trong thẻ, không đẩy ô tìm ra ngoài mép thẻ. */}
      {tools && <div className="flex min-w-0 basis-full flex-wrap items-center gap-2.5">{tools}</div>}
    </header>
  );
}

export function BulkBar({ count, onClear, children }: { count: number; onClear: () => void; children?: ReactNode }) {
  const labels = useLabels();
  return (
    <div role="region" aria-label={labels.selectedCount(count)} className="flex flex-wrap items-center gap-3 border-t border-line bg-brand-50 px-5 py-2.5">
      <b className="text-[13.5px] font-semibold tabular-nums">{labels.selectedCount(count)}</b>
      <div className="flex flex-wrap items-center gap-2">{children}</div>
      <button type="button" onClick={onClear} className={cx("ml-auto text-[13px] font-semibold text-brand-ink hover:text-ink", FOCUS_RING)}>
        {labels.clearSelection}
      </button>
    </div>
  );
}

/** Một ô của hàng khung xương: ô chọn, ô chính (2 vạch, có ô icon nếu cột có `lead`), ô số (căn phải), ô thường,
 *  ô nút thao tác. */
export type SkeletonCell = "check" | "primary" | "lead" | "numeric" | "text" | "actions";

/** Hàng khung xương đúng số cột và hình từng ô (2.11.0, như khung xương bảng của Tino); `cards`: hình thẻ ≤ 767 px. */
export function SkeletonRows({
  cells,
  rows = 5,
  cards = false,
  embedded = false,
  compact = false,
}: {
  cells: SkeletonCell[];
  rows?: number;
  cards?: boolean;
  embedded?: boolean;
  compact?: boolean;
}) {
  return Array.from({ length: rows }, (_, i) => (
    <tr
      key={i}
      className={cx(
        compact ? "h-10" : "h-[52px]",
        "border-t border-line",
        cards &&
          cx(
            "max-md:block max-md:h-auto",
            compact ? "max-md:py-2.5" : "max-md:py-3.5",
            embedded ? "max-md:px-0" : "max-md:px-4",
          ),
      )}
    >
      {cells.map((kind, j) => (
        <td
          key={j}
          className={cx(
            "px-4",
            compact ? "py-2" : "py-3.5",
            embedded ? "first:pl-0 last:pr-0" : "first:pl-5 last:pr-5",
            kind === "numeric" || kind === "actions" ? "text-right" : "text-left",
            cards && "max-md:block max-md:p-0 max-md:py-1 max-md:first:pl-0 max-md:last:pr-0",
            cards && (kind === "check" || kind === "actions") && "max-md:hidden",
          )}
        >
          {kind === "check" ? (
            <Skeleton className="size-4 rounded-[5px]" />
          ) : kind === "actions" ? (
            <Skeleton className="ml-auto size-[34px] rounded-[10px]" />
          ) : kind === "primary" || kind === "lead" ? (
            <span className="flex items-center gap-3">
              {kind === "lead" && <Skeleton className="size-10 shrink-0 rounded-[10px]" />}
              <span className="flex min-w-0 flex-1 flex-col gap-2">
                <Skeleton className="h-3.5 w-3/4" />
                <Skeleton className="h-3 w-1/2" />
              </span>
            </span>
          ) : (
            <Skeleton className={cx("h-3.5", kind === "numeric" ? "ml-auto w-14" : "w-2/3")} />
          )}
        </td>
      ))}
    </tr>
  ));
}

export type RowButtonProps = {
  /** Tên nút cho trình đọc màn hình và chữ gợi ý khi rê chuột, VD "Gia hạn tiembanhxinh.vn". */
  label: string;
  icon: ReactNode;
  /** Có thì vẽ liên kết (thẻ Link của app) thay cho nút. */
  href?: string;
  /** "go": thao tác chính của hàng (VD "Quản lý"), chữ brand-ink như `.kh-ib--go` của Tino. */
  tone?: "default" | "go";
  /** (2.12.0) Trạng thái chỉ đọc theo quyền: không bấm được, nhìn rõ bị khoá (nền `panel-3`, icon `ink-3` đạt AA,
   *  không dùng `opacity`), vẫn nhận focus và rê chuột để trình đọc màn hình đọc lý do (`aria-disabled="true"`). */
  readOnly?: boolean;
  /** (2.12.0) Lý do chỉ đọc (VD "Tài khoản chỉ có quyền xem"): nối vào `aria-label` và `title`. */
  readOnlyReason?: string;
} & Omit<ButtonHTMLAttributes<HTMLButtonElement>, "children">;

/** (2.11.0) Nút icon 34 px bo 10 ở cột thao tác của bảng (`DataTable` prop `rowButtons`), như `.kh-ib` của Tino. */
export function RowButton({
  label,
  icon,
  href,
  tone = "default",
  readOnly = false,
  readOnlyReason,
  className,
  type = "button",
  title,
  onClick,
  disabled,
  ...rest
}: RowButtonProps) {
  const { Link } = useTinoLink();
  const labels = useLabels();
  const baseCls = "inline-grid size-[34px] shrink-0 place-items-center rounded-[10px] transition-colors [&_svg]:size-[18px]";
  // Không dùng opacity làm mờ icon dưới AA: dùng nền panel-3 + màu ink-3 (4,7:1 sáng / 5,73:1 tối).
  const lockedCls = "cursor-not-allowed bg-panel-3 text-ink-3 ring-1 ring-line ring-inset";

  if (readOnly) {
    const reason = readOnlyReason ?? (title && title !== label ? title : labels.readOnly);
    const fullLabel = `${label} — ${reason}`;
    return (
      <button
        type={type}
        aria-disabled="true"
        aria-label={fullLabel}
        title={title ?? fullLabel}
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
        }}
        className={cx(baseCls, lockedCls, FOCUS_RING, className)}
        {...rest}
      >
        {icon}
      </button>
    );
  }

  const cls = cx(
    baseCls,
    tone === "go" ? "text-brand-ink hover:bg-brand-50" : "text-ink-2 hover:bg-panel-3 hover:text-ink",
    "disabled:cursor-not-allowed disabled:bg-panel-3 disabled:text-ink-3 disabled:ring-1 disabled:ring-line disabled:ring-inset disabled:hover:bg-panel-3 disabled:hover:text-ink-3",
    FOCUS_RING,
    className,
  );
  if (href && !disabled) {
    return (
      <Link href={href} aria-label={label} title={title ?? label} className={cls}>
        {icon}
      </Link>
    );
  }
  return (
    <button
      type={type}
      disabled={disabled}
      aria-label={label}
      title={title ?? label}
      onClick={onClick}
      className={cls}
      {...rest}
    >
      {icon}
    </button>
  );
}

interface Selection {
  selected: ReadonlySet<string>;
  onChange: (next: Set<string>) => void;
}

/** Chọn hàng theo rowKey: ô "chọn tất cả" của trang (có mixed); xoá chọn khi lọc hoặc tìm đổi. */
export function useSelection(keys: string[], selection: Selection | undefined, signature: string) {
  const last = useRef(signature);
  const clear = selection?.onChange;
  useEffect(() => {
    if (last.current === signature) return;
    last.current = signature;
    clear?.(new Set());
  }, [signature, clear]);
  const picked = keys.filter((k) => selection?.selected.has(k)).length;
  const write = (keysToSet: string[], on: boolean) => {
    const next = new Set(selection?.selected);
    for (const k of keysToSet) {
      if (on) next.add(k);
      else next.delete(k);
    }
    selection?.onChange(next);
  };
  return {
    all: (picked === 0 ? false : picked === keys.length ? true : "mixed") as boolean | "mixed",
    togglePage: (on: boolean) => write(keys, on),
    toggleRow: (key: string, on: boolean) => write([key], on),
  };
}

export interface TablePagerProps {
  state: TableState;
  total: number;
  pageInfo?: { nextCursor: string | null; prevCursor: string | null };
  pageSizes?: readonly number[];
  update: (next: TableState) => void;
  /** (2.11.0) Danh từ sau dòng tóm tắt, VD "dịch vụ". */
  noun?: string;
  embedded?: boolean;
}

/** Chân bảng: phân trang theo con trỏ nếu có pageInfo, không thì theo trang. */
export function TablePager({ state, total, pageInfo, pageSizes = PAGE_SIZES, update, noun, embedded = false }: TablePagerProps) {
  // Không có hàng: bảng hiện trạng thái rỗng, không có chân. Vừa một trang ở số dòng nhỏ nhất (2.3.1): giữ dòng
  // "x–y trên z", bỏ ô đổi số dòng và nút chuyển trang (trước đây ẩn cả chân, mất dòng đếm).
  if (!pageInfo && total === 0) return null;
  const single = !pageInfo && total <= Math.min(...pageSizes) && state.page <= 1;
  const size = single
    ? { pageSize: state.pageSize }
    : { pageSize: state.pageSize, pageSizes, onPageSize: (n: number) => update(setPageSize(state, n)) };
  const pagerClass = embedded ? "px-0! pb-0!" : undefined;
  return (
    <div className="border-t border-line">
      {pageInfo ? (
        <Pagination
          mode="cursor"
          hasPrev={Boolean(state.cursor)}
          hasNext={Boolean(pageInfo.nextCursor)}
          onPrev={() => update(setCursor(state, pageInfo.prevCursor))}
          onNext={() => update(setCursor(state, pageInfo.nextCursor))}
          className={pagerClass}
          {...size}
        />
      ) : (
        <Pagination page={state.page} total={total} onPage={(p) => update(setPage(state, p))} noun={noun} className={pagerClass} {...size} />
      )}
    </div>
  );
}

export interface TableLoadMore {
  /** Còn hàng để tải (API trả `next_cursor`). Không còn thì ẩn nút. */
  hasMore: boolean;
  /** Đang tải trang kế: nút khoá, chữ "Đang tải…". */
  loading?: boolean;
  onLoadMore: () => void;
  /** Dòng tóm tắt bên trái, VD "Đang hiện 50 sự kiện · mới nhất trước" (đọc khi đổi). */
  summary?: ReactNode;
}

/** Chân bảng tải nối thêm (2.2.0): thay phân trang khi API chỉ trả con trỏ trang kế (useInfiniteQuery). */
export function LoadMoreFooter({ hasMore, loading, onLoadMore, summary, embedded = false }: TableLoadMore & { embedded?: boolean }) {
  const labels = useLabels();
  if (!hasMore && !summary) return null;
  return (
    <div className={cx("flex flex-wrap items-center gap-3 border-t border-line", embedded ? "px-0 pt-3 pb-0" : "px-5 py-3")}>
      <p aria-live="polite" className="text-[13px] text-ink-3">
        {summary}
      </p>
      {hasMore && (
        <Button kind="secondary" size="sm" onClick={onLoadMore} disabled={loading} aria-busy={loading || undefined} className="ml-auto">
          {loading ? labels.loadingMore : labels.loadMore}
        </Button>
      )}
    </div>
  );
}

/** Ô tìm của thanh công cụ: chờ gõ `delay` mili giây (SearchBox giữ chữ đang gõ cục bộ, không mất ký tự khi router
 *  ghi URL chậm); q đổi từ ngoài (Back, link) thì thay chữ. */
function TableSearch({ q, onQuery, placeholder, delay }: { q: string; onQuery: (q: string) => void; placeholder: string; delay: number }) {
  return (
    <SearchBox
      variant="filter"
      value={q}
      onChange={onQuery}
      placeholder={placeholder}
      delay={delay}
      className="min-w-0 flex-[0_1_320px] max-desk:flex-[1_1_100%]"
    />
  );
}
