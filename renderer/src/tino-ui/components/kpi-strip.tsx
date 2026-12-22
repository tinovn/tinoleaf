// tino-ui 2.23.0 (3f28dfe). Không sửa tay: chạy sync
// Thanh số liệu gọn đặt trên đầu trang danh sách (2.23.0): cao khoảng 64 px ở khung rộng, tối đa 6 ô trên một hàng,
// co xuống lưới 2 cột theo container query (số ô lẻ thì ô cuối trải hết hàng), hỗ trợ liên kết/nút bấm lọc,
// trạng thái đang áp (active), đang tải (giữ chiều cao) và lỗi cục bộ từng ô.
import { AlertCircle } from "lucide-react";
import type { ReactNode } from "react";
import { useLabels, useTinoLink } from "../context/tino-ui-provider";
import type { DuoIconName } from "../icons/duo-icon";
import { Skeleton } from "./feedback";
import { IconTile } from "./tile";
import { cx, type Hue, type Tone } from "./utils";

export interface KpiStripItem {
  id: string;
  label: string;
  value: ReactNode;
  /** Chữ phụ ngắn, VD "+12% so với hôm qua". */
  note?: string;
  tone?: Tone;
  icon?: DuoIconName;
  hue?: Hue;
  href?: string;
  onClick?: () => void;
  /** Ô đang áp bộ lọc tương ứng. */
  active?: boolean;
  state?: "ready" | "loading" | "error";
  /** Chữ thay cho số khi state = "error". */
  errorText?: string;
}

export interface KpiStripProps {
  items: KpiStripItem[];
  ariaLabel: string;
  className?: string;
}

const NOTE_TONE: Record<Tone, string> = {
  ok: "text-ok",
  warn: "text-warn",
  bad: "text-bad",
  info: "text-info",
  off: "text-off",
};

/** Lưới theo số cột tối đa trên một hàng (tối đa 6); khung hẹp xếp 2 cột qua container query. */
const GRID_COLS: Record<1 | 2 | 3 | 4 | 5 | 6, string> = {
  1: "grid-cols-1",
  2: "grid-cols-2",
  3: "grid-cols-2 @min-[540px]/kpi-strip:grid-cols-3",
  4: "grid-cols-2 @min-[640px]/kpi-strip:grid-cols-4",
  5: "grid-cols-2 @min-[760px]/kpi-strip:grid-cols-5",
  6: "grid-cols-2 @min-[900px]/kpi-strip:grid-cols-6",
};

/** Ô cuối của số ô lẻ trải hết 2 cột ở khung hẹp và trở về 1 cột ở khung rộng. */
const ODD_LAST_SPAN: Record<3 | 5 | 6, string> = {
  3: "col-span-2 @min-[540px]/kpi-strip:col-span-1",
  5: "col-span-2 @min-[760px]/kpi-strip:col-span-1",
  6: "col-span-2 @min-[900px]/kpi-strip:col-span-1",
};

/** Vòng focus nằm trong ô để không bị cắt bởi overflow-hidden của thẻ ngoài. */
const CELL_FOCUS_RING = "focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-focus";

/** Thanh số liệu gọn đặt trên đầu trang danh sách; trả `null` khi `items` rỗng. */
export function KpiStrip({ items, ariaLabel, className }: KpiStripProps) {
  const { Link } = useTinoLink();
  const labels = useLabels();

  if (items.length === 0) return null;

  const cols = Math.min(items.length, 6) as 1 | 2 | 3 | 4 | 5 | 6;
  const oddLastSpan = items.length > 2 && items.length % 2 === 1 ? ODD_LAST_SPAN[cols as 3 | 5 | 6] : undefined;

  return (
    <section
      aria-label={ariaLabel}
      className={cx("@container/kpi-strip overflow-hidden rounded-card border border-line bg-panel shadow-card", className)}
    >
      <div className={cx("-mr-px -mb-px grid", GRID_COLS[cols])}>
        {items.map((item, idx) => {
          const itemState = item.state ?? "ready";
          const isLoading = itemState === "loading";
          const isError = itemState === "error";
          const isActive = Boolean(item.active);
          const isLink = Boolean(item.href);
          const isButton = !isLink && Boolean(item.onClick);
          const isInteractive = isLink || isButton;
          const isLast = idx === items.length - 1;

          const cellCls = cx(
            "@container/kpi-cell relative flex min-h-[62px] w-full min-w-0 items-center gap-2.5 border-r border-b border-line px-3.5 py-2.5 text-left no-underline transition-colors @min-[640px]/kpi-strip:px-4",
            isLast && oddLastSpan,
            isActive ? "bg-brand-50" : "bg-panel",
            isInteractive && (isActive ? "cursor-pointer hover:bg-brand-100" : "cursor-pointer hover:bg-panel-2"),
            isInteractive && CELL_FOCUS_RING,
          );

          const body = (
            <>
              {item.icon &&
                (isLoading ? (
                  <Skeleton className="size-8 shrink-0 rounded-[10px]" />
                ) : (
                  <IconTile icon={item.icon} hue={item.hue ?? "slate"} size={32} />
                ))}
              <span className="block min-w-0 flex-1">
                <span
                  title={item.label}
                  className={cx(
                    "block min-w-0 truncate text-xs leading-4",
                    isActive ? "font-semibold text-ink" : "font-medium text-ink-3",
                  )}
                >
                  {item.label}
                </span>
                {isLoading ? (
                  <span className="mt-0.5 flex h-6 items-center">
                    <Skeleton className="h-4 w-20" />
                    <span className="sr-only">{labels.loading}</span>
                  </span>
                ) : isError ? (
                  <span className="mt-0.5 flex min-w-0 items-center gap-1.5 text-sm leading-6 font-medium text-bad">
                    <AlertCircle aria-hidden="true" className="size-4 shrink-0" strokeWidth={2} />
                    <span title={item.errorText} className="min-w-0 truncate">
                      {item.errorText ?? "—"}
                    </span>
                  </span>
                ) : (
                  <span className="mt-0.5 flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-0.5">
                    <span
                      data-kpi-value=""
                      className="shrink-0 text-[clamp(14px,9.5cqi,19px)] leading-6 font-[650] tracking-[-0.02em] whitespace-nowrap text-ink tabular-nums"
                    >
                      {item.value}
                    </span>
                    {item.note && (
                      <span
                        title={item.note}
                        className={cx(
                          "min-w-0 max-w-full truncate text-xs leading-4 font-medium",
                          NOTE_TONE[item.tone ?? "off"],
                        )}
                      >
                        {item.note}
                      </span>
                    )}
                  </span>
                )}
              </span>
              {isActive && (
                <span
                  aria-hidden="true"
                  data-kpi-active=""
                  className="pointer-events-none absolute inset-x-0 bottom-0 h-[3px] bg-brand-ink"
                />
              )}
            </>
          );

          if (isLink && item.href) {
            return (
              <Link
                key={item.id}
                href={item.href}
                aria-current={isActive ? "true" : undefined}
                aria-busy={isLoading || undefined}
                data-kpi-cell={item.id}
                className={cellCls}
              >
                {body}
              </Link>
            );
          }

          if (isButton) {
            return (
              <button
                key={item.id}
                type="button"
                onClick={item.onClick}
                aria-pressed={isActive}
                aria-busy={isLoading || undefined}
                data-kpi-cell={item.id}
                className={cellCls}
              >
                {body}
              </button>
            );
          }

          return (
            <div key={item.id} aria-busy={isLoading || undefined} data-kpi-cell={item.id} className={cellCls}>
              {body}
            </div>
          );
        })}
      </div>
    </section>
  );
}
