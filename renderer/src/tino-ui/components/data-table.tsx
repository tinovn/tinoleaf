// tino-ui 2.24.1 (52c5a77). Không sửa tay: chạy sync
// DataTable của Tino v2 (hợp đồng chốt ở 2.0.0; trong dòng 2.x chỉ thêm prop tuỳ chọn). Xem docs/data-table.md.
// - mode "client": bảng tự lọc, tìm (không dấu), sắp xếp, chia trang trên `rows`;
// - mode "server": bảng chỉ hiện `rows` và phát state mới; app gọi API theo state (useTableState cùng tham số).
// - Phân trang theo trang (`total`) hoặc theo con trỏ (`pageInfo`). Đổi sắp xếp, lọc, tìm: về trang 1, bỏ con trỏ.
// - Chọn hàng giữ theo rowKey, tự xoá khi lọc hoặc tìm đổi. Hàng có rowHref thì bấm (hoặc Enter) đi qua navigate.
// - 2.2.0: activeRowKey (hàng đang mở chi tiết), loadMore (tải nối thêm), urlPlain, sortRequired, rowActionsLabel;
//   bôi đen chữ trong hàng không mở hàng; cột grow chỉ lấy phần còn thừa.
// - 2.11.0 theo bảng khu khách Tino (docs/quy-cach-bang.md): đầu bảng viết hoa 11 px, ô đệm 14 / 16 px, cột ngắn một
//   dòng; rowButtons (nút icon), mobile="cards" (≤ 767 px mỗi hàng thành thẻ), noun ở chân bảng, bốn trạng thái
//   (đang tải, trống, không có kết quả lọc có "Xoá lọc", lỗi); không có title thì hàng lọc ra ngoài thẻ.
import { isValidElement, type KeyboardEvent, type MouseEvent, type ReactNode } from "react";
import { useLabels, useTinoLink } from "../context/tino-ui-provider";
import { Button } from "./button";
import { Checkbox } from "./checkbox";
import {
  BulkBar,
  cellClass,
  cellStyle,
  growWidth,
  HeaderCell,
  LoadMoreFooter,
  maxWidthStyle,
  SkeletonRows,
  TablePager,
  Toolbar,
  useSelection,
  type SkeletonCell,
  type TableLoadMore,
} from "./data-table-parts";
import {
  applyClient,
  filterSignature,
  setFilter,
  setQuery,
  toggleSort,
  type Column,
  type TableState,
} from "./data-table-state";
import { EmptyState } from "./feedback";
import { RowActions, type MenuItem } from "./menu";
import { useTableState, type FilterChipGroup } from "./use-table-state";
import { cx } from "./utils";

export interface DataTableSelection {
  selected: ReadonlySet<string>;
  onChange: (next: Set<string>) => void;
  /** Nút thao tác hàng loạt, hiện khi có hàng được chọn. */
  bulkActions?: ReactNode;
}

/** (2.12.0) Một dòng tổng ở chân bảng (`<tfoot>`), VD tạm tính, phí giao hàng, tổng cộng. */
export interface DataTableFooterRow {
  label: ReactNode;
  value: ReactNode;
  /** Dòng tổng nhấn mạnh: chữ đậm `font-semibold text-ink` và đường kẻ đậm hơn. */
  strong?: boolean;
}

/** (2.21.0) Mật độ hiển thị của bảng: `"default"` (~52 px/dòng) hoặc `"compact"` (~40 px/dòng). */
export type DataTableDensity = "default" | "compact";

export interface DataTableProps<R> {
  columns: Column<R>[];
  rows: readonly R[];
  rowKey: (row: R) => string;
  mode?: "client" | "server";
  /** Điều khiển từ ngoài; không truyền thì bảng tự giữ (hoặc theo URL nếu có urlKey). */
  state?: TableState;
  onStateChange?: (state: TableState) => void;
  /** Đồng bộ state lên URL qua adapter searchParams của TinoUIProvider, tiền tố `<urlKey>_`. */
  urlKey?: string;
  /** Tham số URL không tiền tố, bộ lọc đúng tên khoá (VD ?q=&sort=&kind=) để giữ link cũ của app. Cần `urlKey`. */
  urlPlain?: boolean;
  defaultState?: Partial<TableState>;
  /** Tổng số hàng (server, theo trang). Chế độ client tự đếm. */
  total?: number;
  /** Phân trang theo con trỏ (server). */
  pageInfo?: { nextCursor: string | null; prevCursor: string | null };
  pageSizes?: readonly number[];
  /** Tải nối thêm (server, API chỉ trả con trỏ trang kế): thay phân trang bằng nút "Tải thêm". */
  loadMore?: TableLoadMore;
  /** Luôn có sắp xếp: bấm tiêu đề chỉ đổi tăng ↔ giảm, không về "không sắp xếp". */
  sortRequired?: boolean;
  selection?: DataTableSelection;
  /** Hàng đang mở khung chi tiết (mẫu danh sách + chi tiết): nền brand-50, aria-current. */
  activeRowKey?: string | null;
  rowActions?: (row: R) => MenuItem[];
  /** Nhãn nút "…" theo hàng, VD (r) => `Thao tác cho ${r.name}`; mặc định nhãn `rowActions`. */
  rowActionsLabel?: (row: R) => string;
  /** (2.11.0) Nút icon ở cột thao tác, trước nút "…", căn phải (thường 1–2 `<RowButton>`: "Gia hạn", "Quản lý"). */
  rowButtons?: (row: R) => ReactNode;
  rowHref?: (row: R) => string | undefined;
  onRowClick?: (row: R) => void;
  loading?: boolean;
  /** Thay thân bảng khi lỗi (thường là <ErrorState …/>). */
  error?: ReactNode;
  /** Thay thân bảng khi chưa có dữ liệu (thường là <EmptyState …/> có nút tạo). Đang lọc hay tìm mà rỗng thì dùng
   *  `noResults` (2.11.0). */
  empty?: ReactNode;
  /** (2.11.0) Thay thân bảng khi lọc hay tìm không ra hàng nào. Mặc định: "Không có kết quả" + nút "Xoá lọc". */
  noResults?: ReactNode;
  /** (2.11.0) App đang lọc bằng điều khiển ngoài bảng (`FilterBar`): bảng rỗng thì là "không có kết quả lọc". */
  filtered?: boolean;
  /** (2.11.0) Gọi khi bấm "Xoá lọc" ở trạng thái không có kết quả (bảng tự xoá ô tìm và bộ lọc của state). */
  onClearFilters?: () => void;
  /** (2.11.0) Cách bảng co ở ≤ 767 px: "table" (mặc định, như cũ: ẩn đầu bảng, cột thừa cuộn ngang) hoặc "cards"
   *  (chuẩn mới theo Tino: mỗi hàng thành thẻ, ô đầu rộng hết, nút thao tác góc phải trên, các ô còn lại lưới 2 cột
   *  có tên cột nhỏ phía trên). */
  mobile?: "table" | "cards";
  /** (2.21.0) Mật độ hiển thị của bảng: `"default"` (mặc định, giữ nguyên đệm ô ~52 px) hoặc `"compact"` (giảm đệm
   *  dọc ô còn ~40 px/dòng và thu gọn khe thẻ ở khổ hẹp tương ứng). */
  density?: DataTableDensity;
  /** (2.11.0) Danh từ sau dòng tóm tắt ở chân bảng, VD "dịch vụ" → "1–20 / 135 dịch vụ". */
  noun?: string;
  /** Nhãn bảng cho trình đọc màn hình. */
  caption: string;
  title?: ReactNode;
  sub?: ReactNode;
  filterChips?: FilterChipGroup;
  /** Ô tìm. `delay` (2.3.0): mili giây chờ gõ trước khi phát state mới; mặc định 300 khi bảng tự giữ state trên URL,
   *  0 (mỗi phím) khi app giữ state (`state` + `onStateChange`): đặt VD 300 để không gọi API theo từng phím. */
  search?: { placeholder: string; delay?: number };
  /** Nút, liên kết ở cuối thanh công cụ. */
  actions?: ReactNode;
  /** (2.12.0) Nhúng bảng vào trong thẻ chi tiết (`<Card>`) đã có khung và nội dung khác: bỏ vỏ thẻ (`rounded-card`,
   *  `shadow-card`, `bg-panel`) và đệm ngang hai mép (`first:pl-0 last:pr-0`, thẻ 390 `max-md:px-0`) để không viền/đệm
   *  đôi, thẻ ở 390 nằm gọn trong thẻ cha. */
  embedded?: boolean;
  /** (2.12.0) Bảng gọn không thanh công cụ và không phân trang (chế độ `client` hiện toàn bộ hàng), dùng cho bảng dòng
   *  hàng trong chi tiết đơn kết hợp `footer`. */
  bare?: boolean;
  /** (2.12.0) Các dòng tổng ở chân bảng (`<tfoot>`), hiện khi bảng có hàng (VD tạm tính, phí giao hàng, tổng cộng). */
  footer?: DataTableFooterRow[];
  className?: string;
}

export {
  FilterBar,
  type FilterBarActiveItem,
  type FilterBarChips,
  type FilterBarProps,
  type FilterBarSearch,
  type FilterBarSelect,
} from "./filter-bar";
export { RowButton, type RowButtonProps } from "./data-table-parts";

const INTERACTIVE = "a,button,input,select,textarea,label,[role=menuitem]";

function primaryTitle(node: ReactNode): string | undefined {
  if (typeof node === "string") return node || undefined;
  if (isValidElement<{ children?: ReactNode }>(node) && typeof node.props.children === "string") {
    return node.props.children || undefined;
  }
  return undefined;
}

// Ô chính kiểu Tino (2.11.0): tên 15 px đậm, dòng phụ 13 px ink-3 cách 2 px, ô icon 40 px phía trước nếu có `lead`.
// 2.14.0: khi cột khác đặt `grow`, ô đầu giữ nguyên tên một dòng ở ≥ 1241 px và chỉ cắt "…" kèm `title` khi chật (≤ 1240 px);
// cột đặt `maxWidth` cắt một dòng (hoặc tối đa 2 dòng `line-clamp-2` khi kèm `wrap: true`) và gắn `title` khi `cell` trả chuỗi.
function renderCellContent<R>(
  c: Column<R>,
  row: R,
  isPrimary: boolean,
  cards: boolean,
  hasOtherGrow: boolean,
): ReactNode {
  const main = c.cell(row);
  const strong = isPrimary && !c.mono && !c.numeric;
  const primaryBesideGrow = isPrimary && hasOtherGrow;
  const maxStyle = maxWidthStyle(c);
  const align = c.align ?? (c.numeric ? "right" : "left");
  const alignBox = align === "right" ? "ml-auto" : align === "center" ? "mx-auto" : undefined;
  const stringTitle = typeof main === "string" && main ? main : undefined;
  const tightPrimaryCap =
    primaryBesideGrow && !c.maxWidth && !c.wrap
      ? cards
        ? "md:max-wide:max-w-[160px]"
        : "max-wide:max-w-[160px]"
      : undefined;
  const nameTitle = c.maxWidth ? stringTitle : isPrimary ? primaryTitle(main) : undefined;
  let content: ReactNode = main;
  if (c.sub) {
    const sub = c.sub(row);
    const mainCls =
      c.maxWidth && c.wrap
        ? "line-clamp-2 whitespace-normal"
        : cards && isPrimary
          ? "md:truncate"
          : "truncate";
    content = (
      <div
        className={cx(
          "min-w-0",
          tightPrimaryCap,
          c.maxWidth && alignBox,
          c.maxWidth && cards && (c.wrap ? "max-md:w-auto! max-md:max-w-full!" : "max-md:max-w-full!"),
        )}
        style={maxStyle}
      >
        {/* Chế độ thẻ (≤ 767 px): tên ô đầu xuống dòng được để không cắt nhãn cạnh tên; từ 768 px giữ một dòng. */}
        <div className={cx(mainCls, strong && "text-[15px] font-semibold text-ink")} title={nameTitle}>
          {main}
        </div>
        {sub !== undefined && sub !== null && sub !== "" && (
          <div
            className={cx(
              "mt-0.5 font-sans text-[13px] font-normal text-ink-3",
              c.subWrap ? "whitespace-normal" : "truncate",
            )}
          >
            {sub}
          </div>
        )}
      </div>
    );
  } else if (c.maxWidth) {
    content = c.wrap ? (
      <div className={cx("min-w-0", alignBox, cards && "max-md:w-auto! max-md:max-w-full!")} style={maxStyle}>
        <div className={cx("line-clamp-2 whitespace-normal", strong && "text-[15px] font-semibold text-ink")} title={stringTitle}>
          {main}
        </div>
      </div>
    ) : (
      <div
        className={cx("truncate", strong && "text-[15px] font-semibold text-ink", alignBox, cards && "max-md:max-w-full!")}
        style={maxStyle}
        title={stringTitle}
      >
        {main}
      </div>
    );
  } else if (strong && (typeof main === "string" || typeof main === "number")) {
    const clip = c.grow || (primaryBesideGrow && !c.wrap);
    content = (
      <span
        className={cx(
          "text-[15px] font-semibold text-ink",
          clip && (cards && primaryBesideGrow ? "block md:truncate" : "block truncate"),
          tightPrimaryCap,
        )}
        title={clip ? nameTitle : undefined}
      >
        {main}
      </span>
    );
  } else if (primaryBesideGrow && !c.wrap) {
    content = (
      <div className={cx(cards ? "md:truncate" : "truncate", tightPrimaryCap)} title={nameTitle}>
        {main}
      </div>
    );
  }
  if (!c.lead) return content;
  return (
    <div className="flex min-w-0 items-center gap-3">
      {c.lead(row)}
      <div className="min-w-0 flex-1">{content}</div>
    </div>
  );
}

function RowMenu({ items, label }: { items: MenuItem[]; label?: string }) {
  return items.length > 0 ? <RowActions items={items} label={label} /> : null;
}

// Chế độ thẻ (mobile="cards", ≤ 767 px), như `.kh-tbl` của Tino ở khổ hẹp: hàng là lưới 2 cột, ô đầu rộng hết
// (chừa chỗ cho nút thao tác ở góc phải trên), các ô khác có tên cột nhỏ phía trên, chữ căn trái.
const cardRowClass = (embedded: boolean, compact: boolean) =>
  cx(
    "max-md:relative max-md:grid max-md:h-auto max-md:grid-cols-2 max-md:gap-x-3",
    compact ? "max-md:gap-y-1.5 max-md:py-2.5" : "max-md:gap-y-2.5 max-md:py-3.5",
    embedded ? "max-md:px-0" : "max-md:px-4",
  );
// Ô có `hideBelow` không nhận `max-md:block` (sẽ đè `max-*:hidden` và làm cột ẩn hiện lại trong thẻ).
const cardCell = (hidden: boolean) =>
  cx(!hidden && "max-md:block", "max-md:min-w-0 max-md:p-0 max-md:text-left max-md:whitespace-normal max-md:first:pl-0 max-md:last:pr-0");

export function DataTable<R>(props: DataTableProps<R>) {
  const { columns, rows, rowKey, mode = "client", selection, rowActions, rowButtons, rowHref, onRowClick, loading, loadMore } = props;
  const labels = useLabels();
  const { navigate } = useTinoLink();
  const [inner, setInner] = useTableState({
    columns,
    filterChips: props.filterChips,
    urlKey: props.urlKey,
    urlPlain: props.urlPlain,
    defaults: props.defaultState,
    pageSizes: props.pageSizes,
  });
  const state = props.state ?? inner;
  const update = (next: TableState) => {
    if (!props.state) setInner(next);
    props.onStateChange?.(next);
  };

  const bare = Boolean(props.bare);
  const view =
    mode === "client"
      ? applyClient(rows, columns, bare ? { ...state, page: 1, pageSize: Math.max(rows.length, 1) } : state)
      : { rows: [...rows], total: props.total ?? rows.length };
  const grow = growWidth(columns);
  const keys = view.rows.map(rowKey);

  const sel = useSelection(keys, selection, filterSignature(state));

  const clickable = Boolean(rowHref || onRowClick);
  const open = (row: R) => {
    const href = rowHref?.(row);
    if (href) navigate(href);
    else onRowClick?.(row);
  };
  const onClick = (row: R) => (e: MouseEvent<HTMLTableRowElement>) => {
    // Click từ portal (menu "…", popover) đi ngược cây React tới hàng nhưng không nằm trong hàng ở DOM: bỏ qua.
    if (!e.currentTarget.contains(e.target as Node)) return;
    // Người dùng vừa bôi đen chữ trong hàng (VD chép IP): không mở hàng.
    const picked = window.getSelection();
    if (picked && !picked.isCollapsed && picked.toString().trim() && e.currentTarget.contains(picked.anchorNode)) return;
    if (!(e.target as HTMLElement).closest(INTERACTIVE)) open(row);
  };
  const onKey = (row: R) => (e: KeyboardEvent<HTMLTableRowElement>) => {
    if (e.key === "Enter" && e.target === e.currentTarget) open(row);
  };

  const cards = props.mobile === "cards";
  const compact = props.density === "compact";
  const embedded = Boolean(props.embedded);
  const hasActions = Boolean(rowActions || rowButtons);
  const span = columns.length + (selection ? 1 : 0) + (hasActions ? 1 : 0);

  // Bốn trạng thái (2.11.0): đang tải (khung xương), lỗi, không có kết quả lọc (có "Xoá lọc"), chưa có dữ liệu.
  const filtering = Boolean(props.filtered) || state.q.trim() !== "" || Object.keys(state.filters).length > 0;
  const clearFilters = () => {
    update({ ...state, q: "", filters: {}, page: 1, cursor: null });
    props.onClearFilters?.();
  };
  const noRows = view.rows.length === 0 && !loading;
  const bodyNote =
    props.error ??
    (noRows
      ? filtering
        ? (props.noResults ?? (
            <EmptyState
              icon="filter"
              title={labels.noResults}
              text={labels.noMatch}
              action={
                <Button kind="secondary" size="sm" onClick={clearFilters}>
                  {labels.clearFilters}
                </Button>
              }
            />
          ))
        : (props.empty ?? <EmptyState title={labels.noResults} />)
      : null);
  const skeleton: SkeletonCell[] = [
    ...(selection ? (["check"] as const) : []),
    ...columns.map((c, i): SkeletonCell => (i === 0 ? (c.lead ? "lead" : "primary") : c.numeric || c.align === "right" ? "numeric" : "text")),
    ...(hasActions ? (["actions"] as const) : []),
  ];
  const filterKey = props.filterChips?.key;

  const hasToolbar = !bare && Boolean(props.title || props.filterChips || props.search || props.actions);
  // Không có title: hàng lọc nằm ngoài thẻ, phía trên (như Tino); thẻ bắt đầu ngay bằng đầu bảng.
  const toolbarInCard = !bare && Boolean(props.title);
  const hasBulkBar = Boolean(selection && selection.selected.size > 0);
  const hasTopBar = (hasToolbar && toolbarInCard) || hasBulkBar;

  const toolbar = (
    <Toolbar
      title={props.title}
      sub={props.sub}
      filterChips={props.filterChips}
      filterValue={filterKey ? (state.filters[filterKey] ?? "") : ""}
      onFilter={(v) => filterKey && update(setFilter(state, filterKey, v))}
      search={props.search}
      q={state.q}
      onQuery={(q) => update(setQuery(state, q))}
      searchDelay={props.search?.delay ?? (props.urlKey !== undefined && !props.state ? 300 : 0)}
      actions={props.actions}
      embedded={embedded}
    />
  );

  const tableContent = (
    <>
      {toolbarInCard && toolbar}
      {hasBulkBar && selection && (
        <BulkBar count={selection.selected.size} onClear={() => selection.onChange(new Set())}>
          {selection.bulkActions}
        </BulkBar>
      )}
      {/* `relative`: chữ sr-only (định vị tuyệt đối) ở đầu cột thao tác hay sắp xếp nằm gọn trong hộp cuộn, không làm cả trang cuộn ngang.
          `overflow-y-hidden` (2.14.0): theo CSS, `overflow-x: auto` kéo `overflow-y` thành `auto` dễ sinh thanh cuộn dọc lồng
          nếu phần tử con tràn dọc; menu "…" vẽ qua portal ra `<body>` nên không bị cắt. */}
      <div className="relative overflow-x-auto overflow-y-hidden">
        <table aria-label={props.caption} aria-busy={loading || undefined} className={cx("w-full border-collapse text-sm", cards && "max-md:block")}>
          {/* Trống hoặc lỗi: bỏ đầu bảng như Tino, chỉ còn khối trạng thái. */}
          <thead className={cx(embedded ? "border-b border-line" : "bg-panel-2", "max-md:hidden", bodyNote != null && !loading && "hidden")}>
            <tr className={cx(compact ? "h-10" : "h-[46px]", hasTopBar && "border-t border-line")}>
              {selection && (
                <th scope="col" className={cx("py-0", embedded ? "w-9 pl-0" : "w-11 pl-5")}>
                  <Checkbox checked={sel.all} onChange={sel.togglePage} aria-label={labels.selectAll} disabled={keys.length === 0} />
                </th>
              )}
              {columns.map((c) => (
                <HeaderCell
                  key={c.key}
                  column={c}
                  grow={grow}
                  embedded={embedded}
                  sort={state.sort}
                  onSort={() => update(toggleSort(state, c.key, props.sortRequired))}
                />
              ))}
              {hasActions && (
                <th scope="col" className={embedded ? "w-10 pr-0" : "w-12 pr-5"}>
                  <span className="sr-only">{labels.rowActions}</span>
                </th>
              )}
            </tr>
          </thead>
          <tbody className={cx(loading && view.rows.length > 0 && "opacity-60", cards && "max-md:block")}>
            {loading && view.rows.length === 0 && !props.error ? (
              <SkeletonRows cells={skeleton} cards={cards} embedded={embedded} compact={compact} />
            ) : bodyNote ? (
              <tr className={cx(hasTopBar && "border-t border-line", cards && "max-md:block")}>
                <td colSpan={span} className={cx("py-6", embedded ? "px-0" : "px-5", cards && "max-md:block")}>
                  {bodyNote}
                </td>
              </tr>
            ) : (
              view.rows.map((row, i) => {
                const key = keys[i] ?? String(i);
                const active = props.activeRowKey != null && props.activeRowKey === key;
                return (
                  <tr
                    key={key}
                    tabIndex={clickable ? 0 : undefined}
                    onClick={clickable ? onClick(row) : undefined}
                    onKeyDown={clickable ? onKey(row) : undefined}
                    aria-selected={selection ? selection.selected.has(key) : undefined}
                    aria-current={active || undefined}
                    className={cx(
                      compact ? "h-10" : "h-[52px]",
                      "border-t border-line transition-colors",
                      !hasTopBar && "max-md:first:border-t-0",
                      active ? "bg-brand-50" : "hover:bg-panel-2",
                      clickable && "cursor-pointer focus:outline-hidden focus-kbd:bg-panel-2 focus-kbd:shadow-[inset_2px_0_0_var(--color-ink)]",
                      cards && cardRowClass(embedded, compact),
                    )}
                  >
                    {selection && (
                      <td className={cx(embedded ? "w-9 pl-0" : "w-11 pl-5", cards && "max-md:hidden")}>
                        <Checkbox checked={selection.selected.has(key)} onChange={(on) => sel.toggleRow(key, on)} aria-label={labels.selectRow} />
                      </td>
                    )}
                    {columns.map((c, colIdx) => (
                      <td
                        key={c.key}
                        className={cx(
                          cellClass(c, true, colIdx === 0, embedded),
                          compact ? "py-2" : "py-3.5",
                          cards && cardCell(Boolean(c.hideBelow)),
                          // Cột grow bỏ bề rộng đặt sẵn ở chế độ thẻ (đè style) để ô không bị co trong lưới 2 cột.
                          cards && c.grow && "max-md:w-auto! max-md:max-w-none",
                          // Ô đầu rộng hết thẻ, chừa chỗ cho nút thao tác.
                          cards &&
                            colIdx === 0 &&
                            cx("max-md:col-span-2", rowButtons ? "max-md:pr-28" : rowActions && "max-md:pr-12"),
                        )}
                        style={cellStyle(c, grow, false)}
                      >
                        {cards && colIdx > 0 && c.cardLabel !== false && (
                          <span className="mb-0.5 hidden font-sans text-xs font-normal text-ink-3 max-md:block">
                            {c.header}
                          </span>
                        )}
                        {renderCellContent(c, row, colIdx === 0, cards, grow !== null && !c.grow)}
                      </td>
                    ))}
                    {hasActions && (
                      <td
                        className={cx(
                          "pl-2 text-right whitespace-nowrap",
                          embedded ? "pr-0" : "pr-5",
                          cards &&
                            cx(
                              "max-md:absolute max-md:p-0",
                              compact ? "max-md:top-1.5" : "max-md:top-2.5",
                              embedded ? "max-md:right-0" : "max-md:right-2.5",
                            ),
                        )}
                      >
                        {/* (2.3.0) Hàng không có thao tác nào: giữ ô cho thẳng cột, không vẽ nút "…" rỗng. */}
                        <span className="inline-flex items-center justify-end gap-0.5">
                          {rowButtons?.(row)}
                          {rowActions && <RowMenu items={rowActions(row)} label={props.rowActionsLabel?.(row)} />}
                        </span>
                      </td>
                    )}
                  </tr>
                );
              })
            )}
          </tbody>
          {props.footer && props.footer.length > 0 && !bodyNote && !(loading && view.rows.length === 0) && (
            <tfoot className={cx(cards && "max-md:block")}>
              {props.footer.map((item, idx) => (
                <tr
                  key={idx}
                  className={cx(
                    "border-t",
                    item.strong ? (embedded ? "border-line-2" : "border-line-2 bg-panel-2") : "border-line",
                    cards && "max-md:block",
                  )}
                >
                  <td
                    colSpan={span}
                    className={cx(compact ? "py-2" : "py-3", embedded ? "px-0" : "px-5 max-md:px-4", cards && "max-md:block")}
                  >
                    <div className="flex items-center justify-between gap-4">
                      <span className={item.strong ? "font-semibold text-ink" : "text-ink-2"}>{item.label}</span>
                      <span
                        className={cx(
                          "text-right whitespace-nowrap tabular-nums",
                          item.strong ? "text-[15px] font-semibold text-ink" : "font-medium text-ink",
                        )}
                      >
                        {item.value}
                      </span>
                    </div>
                  </td>
                </tr>
              ))}
            </tfoot>
          )}
        </table>
      </div>
      {!bare &&
        !props.error &&
        (loadMore ? (
          <LoadMoreFooter {...loadMore} embedded={embedded} />
        ) : (
          <TablePager
            state={state}
            total={view.total}
            pageInfo={props.pageInfo}
            pageSizes={props.pageSizes}
            update={update}
            noun={props.noun}
            embedded={embedded}
          />
        ))}
    </>
  );

  const card = embedded ? (
    <div className={cx("min-w-0", (toolbarInCard || !hasToolbar) && props.className)}>{tableContent}</div>
  ) : (
    <section className={cx("min-w-0 overflow-hidden rounded-card bg-panel shadow-card", (toolbarInCard || !hasToolbar) && props.className)}>
      {tableContent}
    </section>
  );

  if (toolbarInCard || !hasToolbar) return card;
  return (
    <div className={cx("min-w-0", props.className)}>
      {toolbar}
      {card}
    </div>
  );
}
