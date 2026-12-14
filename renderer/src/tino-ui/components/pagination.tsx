// tino-ui 2.11.3 (424e9ec). Không sửa tay: chạy sync
// Phân trang ở chân bảng: theo trang (số trang có dấu "…") hoặc theo con trỏ (chỉ trước/sau).
// DataTable dùng; app cũng dùng riêng được.
// 2.11.0 theo `.kh-pgr` của khu khách Tino: trái "1–20 / 135 dịch vụ" (danh từ do app truyền); phải ô "20 / trang"
// (tuỳ chọn), nút trước/sau dạng icon và tối đa 5 số trang quanh trang đang xem, thêm trang đầu, trang cuối và "…" khi
// nhiều trang. Nút ô 36 px bo 10 có viền; trang đang xem nền selected chữ trắng. Dưới 640 px gọn còn "Trang 3 / 7"
// giữa hai nút trước/sau.
import { ChevronDown, ChevronLeft, ChevronRight } from "lucide-react";
import type { ReactNode } from "react";
import { useLabels } from "../context/tino-ui-provider";
import { cx, FOCUS_RING } from "./utils";

interface SizeProps {
  pageSize?: number;
  pageSizes?: readonly number[];
  onPageSize?: (size: number) => void;
}

export type PaginationProps = SizeProps &
  (
    | {
        mode?: "page";
        page: number;
        pageSize: number;
        total: number;
        onPage: (page: number) => void;
        /** (2.11.0) Danh từ sau dòng tóm tắt, VD "dịch vụ" → "1–20 / 135 dịch vụ". */
        noun?: string;
      }
    | { mode: "cursor"; hasPrev: boolean; hasNext: boolean; onPrev: () => void; onNext: () => void; summary?: ReactNode }
  ) & { className?: string };

/** Các ô số trang quanh trang hiện tại: 1 … 4 5 6 … 52 (cửa sổ 7 ô, giữ cho app đang dùng; Pagination 2.11.0 dùng
 *  `pageNumbers`). */
export function pageWindow(page: number, count: number): Array<number | "gap"> {
  if (count <= 7) return Array.from({ length: count }, (_, i) => i + 1);
  const from = Math.max(2, Math.min(page - 1, count - 4));
  const to = Math.min(count - 1, Math.max(page + 1, 5));
  const mid = Array.from({ length: to - from + 1 }, (_, i) => from + i);
  return [1, ...(from > 2 ? (["gap"] as const) : []), ...mid, ...(to < count - 1 ? (["gap"] as const) : []), count];
}

/** (2.11.0) Số trang kiểu Tino: tối đa `size` (5) số quanh trang đang xem; ngoài cửa sổ thì thêm trang đầu, trang cuối
 *  và "…" khi có trang bị ẩn. VD trang 1 / 7: 1 2 3 4 5 … 7; trang 26 / 52: 1 … 24 25 26 27 28 … 52. */
export function pageNumbers(page: number, count: number, size = 5): Array<number | "gap"> {
  if (count <= size) return Array.from({ length: count }, (_, i) => i + 1);
  const start = Math.max(1, Math.min(page - Math.floor(size / 2), count - size + 1));
  const end = start + size - 1;
  const mid = Array.from({ length: size }, (_, i) => start + i);
  const head: Array<number | "gap"> = start > 1 ? [1, ...(start > 2 ? (["gap"] as const) : [])] : [];
  const tail: Array<number | "gap"> = end < count ? [...(end < count - 1 ? (["gap"] as const) : []), count] : [];
  return [...head, ...mid, ...tail];
}

// Nút ô 36 px bo 10, viền 1 px line, chữ 14 px đậm (`.kh-pgn button` của Tino).
const BTN =
  "grid h-9 min-w-9 place-items-center rounded-[10px] px-2 text-sm font-semibold tabular-nums text-ink-2 ring-1 ring-line ring-inset transition-colors hover:bg-panel-2 hover:text-ink disabled:pointer-events-none disabled:opacity-40";
const CURRENT = "bg-selected text-on-selected ring-0 hover:bg-selected hover:text-on-selected";

export function Pagination(props: PaginationProps) {
  const labels = useLabels();
  const size = props.pageSizes && props.onPageSize && props.pageSize !== undefined && (
    <label className="relative flex items-center max-sm:hidden">
      <span className="sr-only">{labels.pageSize}</span>
      <select
        value={props.pageSize}
        onChange={(e) => props.onPageSize?.(Number(e.target.value))}
        className={cx(
          // Ô chọn giữ viền line-strong (≥ 3:1) như mọi ô nhập; nút số dùng viền nhạt như Tino (chữ số tự nói là nút).
          "h-9 cursor-pointer appearance-none rounded-full bg-panel pr-8 pl-3.5 text-sm font-medium text-ink-2 ring-1 ring-line-strong ring-inset hover:ring-ink-3",
          FOCUS_RING,
        )}
      >
        {props.pageSizes.map((n) => (
          <option key={n} value={n}>
            {labels.rowsPerPage(n)}
          </option>
        ))}
      </select>
      <ChevronDown aria-hidden="true" className="pointer-events-none absolute right-3 size-4 text-ink-3" strokeWidth={2} />
    </label>
  );
  const prev = (disabled: boolean, onClick: () => void) => (
    <button type="button" aria-label={labels.prevPage} disabled={disabled} onClick={onClick} className={cx(BTN, FOCUS_RING)}>
      <ChevronLeft aria-hidden="true" className="size-4" strokeWidth={2.2} />
    </button>
  );
  const next = (disabled: boolean, onClick: () => void) => (
    <button type="button" aria-label={labels.nextPage} disabled={disabled} onClick={onClick} className={cx(BTN, FOCUS_RING)}>
      <ChevronRight aria-hidden="true" className="size-4" strokeWidth={2.2} />
    </button>
  );

  let summary: ReactNode;
  let controls: ReactNode;
  let several = false;
  if (props.mode === "cursor") {
    summary = props.summary;
    controls = (
      <>
        {prev(!props.hasPrev, props.onPrev)}
        {next(!props.hasNext, props.onNext)}
      </>
    );
  } else {
    const count = Math.max(1, Math.ceil(props.total / props.pageSize));
    const page = Math.min(Math.max(1, props.page), count);
    const from = props.total === 0 ? 0 : (page - 1) * props.pageSize + 1;
    summary = labels.rangeOf(from, Math.min(page * props.pageSize, props.total), props.total, props.noun);
    several = count > 1;
    // Chỉ một trang (2.3.1): giữ dòng đếm, không vẽ nút chuyển trang (trước đây vẽ nút bị khoá).
    controls = several && (
      <>
        {prev(page <= 1, () => props.onPage(page - 1))}
        {pageNumbers(page, count).map((p, i) =>
          p === "gap" ? (
            <span key={`gap-${i}`} aria-hidden="true" className="grid h-9 w-6 place-items-center text-ink-3 max-sm:hidden">
              …
            </span>
          ) : (
            <button
              key={p}
              type="button"
              aria-label={labels.pageN(p)}
              aria-current={p === page ? "page" : undefined}
              onClick={() => props.onPage(p)}
              className={cx(BTN, FOCUS_RING, p === page && CURRENT, "max-sm:hidden")}
            >
              {p}
            </button>
          ),
        )}
        <span className="px-2 text-sm font-medium whitespace-nowrap text-ink-2 tabular-nums sm:hidden">{labels.pageOf(page, count)}</span>
        {next(page >= count, () => props.onPage(page + 1))}
      </>
    );
  }

  const body = (
    <>
      {/* Dưới 640 px có nhiều trang: bỏ dòng tóm tắt, còn "Trang 3 / 7" giữa hai nút. */}
      <span className={cx("text-sm text-ink-3 tabular-nums", several && "max-sm:hidden")}>{summary}</span>
      {(size || controls) && (
        <div className="flex items-center gap-3 max-sm:w-full max-sm:justify-center">
          {size}
          {controls && <div className="flex items-center gap-1">{controls}</div>}
        </div>
      )}
    </>
  );
  const cls = cx("flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-5 py-3", props.className);
  // Không còn nút hay ô chọn nào: chỉ là dòng đếm, không dựng landmark điều hướng rỗng.
  return size || controls ? (
    <nav aria-label={labels.pagination} className={cls}>
      {body}
    </nav>
  ) : (
    <div className={cls}>{body}</div>
  );
}
