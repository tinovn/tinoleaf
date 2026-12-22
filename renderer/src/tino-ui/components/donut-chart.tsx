// tino-ui 2.22.1 (5dbf3c0). Không sửa tay: chạy sync
// Biểu đồ vòng tròn tỷ trọng (DonutChart) vẽ bằng SVG thuần, không thư viện ngoài, không style=, không màu hex.
// - Khe 2 px màu stroke-panel tách hai lát; đúng 1 lát 100% vẽ vòng khép kín và không kẻ khe.
// - Tổng phần trăm hiển thị luôn bằng 100,0% (phương pháp phần dư lớn nhất).
// - Điều hướng bàn phím (mũi tên, Home, End, Esc) tương đồng BarChart; rê/focus lát đổi nội dung tâm vòng.
import { useRef, useState, type FocusEvent, type KeyboardEvent, type PointerEvent } from "react";
import { useLabels } from "../context/tino-ui-provider";
import {
  allocatePercentTenths,
  computeDonutArcs,
  DONUT_ACTIVE_STROKE,
  DONUT_CENTER,
  DONUT_RADIUS,
  DONUT_STROKE,
  DONUT_VIEWBOX,
  sanitizeSliceValue,
} from "./donut-chart-math";
import { cx, FOCUS_RING } from "./utils";

export interface DonutSlice {
  label: string;
  value: number;
  /** Lớp Tailwind cho cung SVG, ví dụ "stroke-hue-blue". */
  strokeClass: string;
  /** Lớp Tailwind cho ô ký hiệu chú giải, ví dụ "bg-hue-blue". */
  swatchClass: string;
}

export interface DonutChartProps {
  slices: readonly DonutSlice[];
  /** Giá trị tổng hiển thị mặc định ở tâm vòng khi chưa trỏ vào lát nào. */
  centerValue?: string;
  /** Nhãn phụ nhỏ dưới con số ở tâm (ví dụ "Tổng đơn"). */
  centerLabel?: string;
  formatValue?: (value: number) => string;
  /** Đường kính vòng SVG (px), mặc định 168. */
  size?: number;
  ariaLabel?: string;
  className?: string;
}

// Ký hiệu hình học khác nhau theo thứ tự lát để phân biệt không chỉ dựa vào màu sắc (WCAG 1.4.1).
const SWATCH_SHAPES = [
  "size-2.5 rounded-full",
  "size-2.5 rounded-[2px]",
  "size-2 rotate-45 rounded-[1px]",
  "h-1.5 w-3 rounded-full",
  "size-2.5 rounded-tl-full rounded-br-full",
  "size-2.5 rounded-t-full rounded-b-[2px]",
  "h-2.5 w-1.5 rounded-full",
] as const;

export function DonutChart({
  slices,
  centerValue,
  centerLabel,
  formatValue,
  size = 168,
  ariaLabel,
  className,
}: DonutChartProps) {
  const uiLabels = useLabels();
  const [active, setActive] = useState<number | null>(null);
  const legendRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const lastPointerTypeRef = useRef<string>("mouse");
  const n = slices.length;

  if (n === 0) return null;

  const localeTag = uiLabels.dateLocale === "en" ? "en-US" : "vi-VN";
  const fmtValue = formatValue ?? ((v: number) => v.toLocaleString(localeTag));
  const fmtPct = (tenths: number) =>
    `${(tenths / 10).toLocaleString(localeTag, { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%`;

  const rawValues = slices.map((s) => sanitizeSliceValue(s.value));
  const total = rawValues.reduce((sum, v) => sum + v, 0);
  const pctTenths = allocatePercentTenths(rawValues);
  const arcs = computeDonutArcs(rawValues);
  const resolvedActive = active !== null && active < n ? active : null;
  const activeSlice = resolvedActive !== null ? slices[resolvedActive] : null;
  const activeValue = resolvedActive !== null ? (rawValues[resolvedActive] ?? 0) : 0;
  const activePct = resolvedActive !== null ? fmtPct(pctTenths[resolvedActive] ?? 0) : "";
  const rovingIndex = resolvedActive ?? 0;

  const defaultCenterValue = centerValue ?? fmtValue(total);

  const stepActive = (key: string, fromLegend: boolean): number | null | undefined => {
    if (key === "Escape") return null;
    if (key === "Home") return 0;
    if (key === "End") return n - 1;
    if (key === "ArrowRight" || key === "ArrowDown") {
      return resolvedActive === null ? 0 : Math.min(n - 1, resolvedActive + 1);
    }
    if (key === "ArrowLeft" || key === "ArrowUp") {
      return resolvedActive === null ? n - 1 : Math.max(0, resolvedActive - 1);
    }
    if (fromLegend && (key === "Enter" || key === " ")) return undefined;
    return undefined;
  };

  const onRingKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const next = stepActive(e.key, false);
    if (next === undefined) return;
    if (e.key === "Escape" && resolvedActive === null) return;
    setActive(next);
    e.preventDefault();
  };

  const onLegendKeyDown = (e: KeyboardEvent<HTMLButtonElement>) => {
    const next = stepActive(e.key, true);
    if (next === undefined) return;
    if (e.key === "Escape") {
      if (resolvedActive !== null) {
        setActive(null);
        e.preventDefault();
      }
      return;
    }
    setActive(next);
    if (next !== null) legendRefs.current[next]?.focus();
    e.preventDefault();
  };

  const handleContainerBlur = (e: FocusEvent<HTMLDivElement>) => {
    if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
      setActive(null);
    }
  };

  const handlePointerDown = (e: PointerEvent<HTMLDivElement>) => {
    lastPointerTypeRef.current = e.pointerType;
  };

  const handlePointerMove = (e: PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === "mouse") lastPointerTypeRef.current = "mouse";
  };

  const handleMouseLeave = () => {
    // Màn cảm ứng tự phát mouseleave ngay sau click của một cú chạm; chỉ xoá active khi rời con trỏ chuột thật.
    if (lastPointerTypeRef.current === "touch") return;
    setActive(null);
  };

  return (
    <figure aria-label={ariaLabel} className={cx("@container/donut m-0 min-w-0", className)}>
      <div
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onMouseLeave={handleMouseLeave}
        onBlur={handleContainerBlur}
        className="flex min-w-0 flex-col items-center gap-5 @min-[420px]/donut:flex-row @min-[420px]/donut:items-center @min-[420px]/donut:gap-6"
      >
        <div
          role="group"
          aria-label={ariaLabel}
          tabIndex={0}
          onKeyDown={onRingKeyDown}
          className={cx("relative inline-flex max-w-full shrink-0 items-center justify-center rounded-full", FOCUS_RING)}
        >
          <svg
            width={size}
            height={size}
            viewBox={`0 0 ${DONUT_VIEWBOX} ${DONUT_VIEWBOX}`}
            aria-hidden="true"
            className="block h-auto max-w-full shrink-0 overflow-visible"
          >
            {arcs.length === 0 ? (
              <circle
                cx={DONUT_CENTER}
                cy={DONUT_CENTER}
                r={DONUT_RADIUS}
                fill="none"
                strokeWidth={DONUT_STROKE}
                className="stroke-panel-3"
              />
            ) : (
              <>
                {arcs.map((seg) => {
                  const slice = slices[seg.index]!;
                  const isActive = resolvedActive === seg.index;
                  const strokeW = isActive ? DONUT_ACTIVE_STROKE : DONUT_STROKE;
                  const dimClass = resolvedActive !== null && !isActive ? "opacity-75" : undefined;

                  return seg.fullCircle ? (
                    <circle
                      key={seg.index}
                      data-donut-slice={seg.index}
                      cx={DONUT_CENTER}
                      cy={DONUT_CENTER}
                      r={DONUT_RADIUS}
                      fill="none"
                      strokeWidth={strokeW}
                      onMouseEnter={() => setActive(seg.index)}
                      onClick={() => setActive(seg.index)}
                      className={cx("cursor-pointer transition-opacity", slice.strokeClass, dimClass)}
                    />
                  ) : (
                    <path
                      key={seg.index}
                      data-donut-slice={seg.index}
                      d={seg.path}
                      fill="none"
                      strokeWidth={strokeW}
                      strokeLinecap="butt"
                      onMouseEnter={() => setActive(seg.index)}
                      onClick={() => setActive(seg.index)}
                      className={cx("cursor-pointer transition-opacity", slice.strokeClass, dimClass)}
                    />
                  );
                })}
                {arcs.length > 1 &&
                  arcs.map((seg) => (
                    <line
                      key={`div-${seg.index}`}
                      data-donut-divider="true"
                      x1={seg.divider.x1}
                      y1={seg.divider.y1}
                      x2={seg.divider.x2}
                      y2={seg.divider.y2}
                      strokeWidth={2}
                      className="pointer-events-none stroke-panel"
                    />
                  ))}
              </>
            )}
          </svg>

          <div
            data-donut-center="true"
            className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center"
          >
            {activeSlice ? (
              <div role="status" className="w-[56%] min-w-0 text-center">
                <p className="truncate text-[11px] leading-tight font-medium text-ink-2">{activeSlice.label}</p>
                <p className="mt-0.5 truncate text-[16px] leading-tight font-[650] tracking-[-0.02em] text-ink tabular-nums">
                  {fmtValue(activeValue)}
                </p>
                <p className="mt-0.5 truncate text-[11.5px] leading-tight font-semibold text-brand-ink tabular-nums">
                  {activePct}
                </p>
              </div>
            ) : (
              <div className="w-[56%] min-w-0 text-center">
                <p className="truncate text-[18px] leading-tight font-[650] tracking-[-0.02em] text-ink tabular-nums">
                  {defaultCenterValue}
                </p>
                {centerLabel && (
                  <p className="mt-0.5 truncate text-[11.5px] leading-tight text-ink-3">{centerLabel}</p>
                )}
              </div>
            )}
          </div>
        </div>

        <ul className="w-full min-w-0 flex-1 space-y-1">
          {slices.map((slice, i) => {
            const isActive = resolvedActive === i;
            const val = rawValues[i] ?? 0;
            const pct = fmtPct(pctTenths[i] ?? 0);
            const shape = SWATCH_SHAPES[i % SWATCH_SHAPES.length];
            return (
              <li key={`${slice.label}-${i}`} className="min-w-0">
                <button
                  ref={(node) => {
                    legendRefs.current[i] = node;
                  }}
                  type="button"
                  tabIndex={i === rovingIndex ? 0 : -1}
                  aria-pressed={isActive}
                  onMouseEnter={() => setActive(i)}
                  onFocus={() => setActive(i)}
                  onClick={() => setActive(i)}
                  onKeyDown={onLegendKeyDown}
                  className={cx(
                    "flex w-full min-w-0 cursor-pointer items-center gap-2.5 rounded-lg px-2 py-1.5 text-left text-[13px] transition-colors",
                    isActive ? "bg-panel-2 text-ink" : "text-ink-2 hover:bg-panel-2 hover:text-ink",
                    FOCUS_RING,
                  )}
                >
                  <span aria-hidden="true" className="grid size-3.5 shrink-0 place-items-center">
                    <i className={cx("block", shape, slice.swatchClass)} />
                  </span>
                  <span className="min-w-0 flex-1 truncate font-medium text-ink">{slice.label}</span>{" "}
                  <span className="shrink-0 font-semibold text-ink tabular-nums">{fmtValue(val)}</span>{" "}
                  <span data-donut-pct="true" className="w-12 shrink-0 text-right text-xs text-ink-3 tabular-nums">
                    {pct}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      </div>
    </figure>
  );
}
