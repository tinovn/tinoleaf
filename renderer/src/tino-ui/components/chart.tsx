// tino-ui 2.24.0 (703b729). Không sửa tay: chạy sync
// Biểu đồ của Tino v2 (DESIGN-SYSTEM §6), vẽ bằng SVG/HTML, không thư viện biểu đồ.
// - BarChart: cột chồng hoặc cột nhóm cạnh nhau (mode="grouped"), lưới 4 vạch, trục dọc tuỳ chọn (yAxis),
//   tự ẩn chú thích khi chỉ một chuỗi, cột bo 5 phía trên, cột cuối đậm (highlightLast), tooltip kẹp trong vùng vẽ.
// - AreaChart: biểu đồ vùng của khối hero (bg-hero): nét neon, vùng mờ dần, chấm + tooltip nền trắng.
//   Rê chuột, chạm, hoặc Tab rồi mũi tên trái/phải để dò từng điểm. Chữ trong tooltip do app định dạng.
import { useId, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { useLabels } from "../context/tino-ui-provider";
import { barAxisScale } from "./bar-chart-scale";
import { placeTip } from "./chart-tooltip";
import { cx, FOCUS_RING } from "./utils";

export interface BarSeries {
  name: string;
  /** Class nền của cột và chấm chú thích, VD "bg-brand", "bg-warn-bar". */
  color: string;
  data: number[];
}

export interface BarChartProps {
  labels: string[];
  series: BarSeries[];
  /** Hiện nhãn trục ngang mỗi `every` cột (nhãn cuối luôn hiện). */
  every?: number;
  highlightLast?: boolean;
  height?: number;
  /** Mô tả cho trình đọc màn hình. */
  label?: string;
  /** (2.12.0) Hiện trục dọc có số rút gọn (nghìn/triệu theo locale vi); truyền hàm để tự định dạng. Mặc định tắt. */
  yAxis?: boolean | ((value: number) => string);
  /** (2.12.0) Định dạng giá trị chi tiết trong tooltip (mặc định số nguyên theo locale vi). */
  formatValue?: (value: number) => string;
  /** (2.12.0) Hiện hoặc ẩn hàng chú thích; mặc định tự ẩn khi chỉ có một chuỗi, hiện khi từ hai chuỗi trở lên. */
  legend?: boolean;
  /** (2.12.0) Xếp nhiều chuỗi: "stacked" (cộng dồn, mặc định) hoặc "grouped" (cột nhóm cạnh nhau, không cộng dồn). */
  mode?: "stacked" | "grouped";
  /** (2.12.0) Tự vẽ nội dung tooltip khi rê chuột, chạm, hoặc dò bằng bàn phím. */
  tip?: (index: number) => ReactNode;
}

const defaultBarValue = (v: number): string => v.toLocaleString("vi-VN");

export function BarChart({
  labels,
  series,
  every = 1,
  highlightLast,
  height = 180,
  label,
  yAxis = false,
  formatValue = defaultBarValue,
  legend,
  mode = "stacked",
  tip,
}: BarChartProps) {
  const uiLabels = useLabels();
  const n = labels.length;
  const grouped = mode === "grouped";
  const hasYAxis = Boolean(yAxis);
  const showLegend = legend ?? series.length > 1;

  const [hover, setHover] = useState<number | null>(null);
  const plot = useRef<HTMLDivElement>(null);
  const tipBox = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState<{ w: number; tw: number; th: number } | null>(null);
  const active = hover !== null && hover < n ? hover : null;

  useLayoutEffect(() => {
    if (active === null) return;
    const g = plot.current;
    const t = tipBox.current;
    if (!g || !t) return;
    const measure = () =>
      setBox((b) => {
        const next = { w: g.clientWidth, tw: t.offsetWidth, th: t.offsetHeight };
        return b && b.w === next.w && b.tw === next.tw && b.th === next.th ? b : next;
      });
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(measure);
    ro.observe(g);
    ro.observe(t);
    return () => ro.disconnect();
  }, [active, n, series.length]);

  const colPeaks = labels.map((_, i) =>
    grouped
      ? Math.max(0, ...series.map((se) => Math.max(0, se.data[i] ?? 0)))
      : series.reduce((sum, se) => sum + Math.max(0, se.data[i] ?? 0), 0),
  );
  const rawMax = Math.max(0, ...colPeaks);
  const steps = height < 120 ? 2 : 4;
  const scale = hasYAxis ? barAxisScale(rawMax, steps) : null;
  const max = scale ? scale.max : rawMax * 1.08 || 1;
  const formatTick = typeof yAxis === "function" ? yAxis : uiLabels.compactNumber;

  const gap = grouped ? (n > 20 ? "gap-1" : "gap-3") : n > 20 ? "gap-[3px]" : "gap-2";
  const innerGap = n > 14 || series.length >= 3 ? "gap-px" : "gap-0.5";
  const gridBg =
    hasYAxis && steps === 2
      ? "border-t border-line bg-[repeating-linear-gradient(to_top,var(--color-line)_0_1px,transparent_1px_50%)]"
      : cx(
          "bg-[repeating-linear-gradient(to_top,var(--color-line)_0_1px,transparent_1px_25%)]",
          hasYAxis && "border-t border-line",
        );

  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    if (n === 0) return;
    if (e.key === "Escape") {
      if (active !== null) {
        setHover(null);
        e.preventDefault();
      }
      return;
    }
    if (e.key === "Home") setHover(0);
    else if (e.key === "End") setHover(n - 1);
    else if (e.key === "ArrowRight") setHover(active === null ? 0 : Math.min(n - 1, active + 1));
    else if (e.key === "ArrowLeft") setHover(active === null ? n - 1 : Math.max(0, active - 1));
    else return;
    e.preventDefault();
  };

  const tipStyle = (() => {
    if (active === null) return undefined;
    const peak = colPeaks[active] ?? 0;
    const barTop = height - (peak / max) * height;
    if (box && box.w > 0 && box.tw > 0) {
      const placed = placeTip({
        x: ((active + 0.5) / Math.max(n, 1)) * box.w,
        y: Math.max(8, Math.min(height - 8, barTop)),
        plotW: box.w,
        tipW: box.tw,
        tipH: box.th,
        preferLeft: active >= n / 2,
      });
      return { left: placed.left, top: Math.max(0, Math.min(placed.top, Math.max(0, height - box.th))) };
    }
    return {
      left: `${((active + 0.5) / Math.max(n, 1)) * 100}%`,
      top: 8,
      translate: active >= n / 2 ? "calc(-100% - 12px) 0" : "12px 0",
    };
  })();

  const plotAndAxis = (
    <>
      <div
        ref={plot}
        role="group"
        aria-label={label}
        tabIndex={n > 0 ? 0 : undefined}
        onKeyDown={onKey}
        onBlur={() => setHover(null)}
        onMouseLeave={() => setHover(null)}
        className={cx("relative flex items-end", gridBg, gap, FOCUS_RING)}
        style={{ height }}
      >
        {labels.map((l, i) => (
          <span
            key={`${l}-${i}`}
            title={l}
            onMouseEnter={() => setHover(i)}
            onClick={() => setHover(i)}
            className={cx(
              "flex h-full min-w-0 flex-1",
              grouped ? cx("items-end", innerGap) : "flex-col-reverse gap-0.5",
            )}
          >
            {series.map((se, j) => {
              const val = Math.max(0, se.data[i] ?? 0);
              return (
                <i
                  key={se.name}
                  className={cx(
                    "block",
                    val > 0 && "min-h-0.5",
                    grouped
                      ? "flex-1 rounded-t-[4px] rounded-b-[2px]"
                      : j === series.length - 1
                        ? "rounded-t-[5px] rounded-b-[2px]"
                        : "rounded-[2px]",
                    highlightLast && j === 0 && i < n - 1 ? "bg-brand-200" : se.color,
                  )}
                  style={{ height: `${(val / max) * 100}%` }}
                />
              );
            })}
          </span>
        ))}
        {active !== null && (
          <div
            ref={tipBox}
            role="status"
            className="pointer-events-none absolute z-10 max-w-full overflow-hidden rounded-[10px] bg-tip px-2.5 py-1.5 text-xs text-tip-fg shadow-pop"
            style={tipStyle}
          >
            {tip ? (
              tip(active)
            ) : (
              <>
                <p className="truncate font-semibold">{labels[active]}</p>
                <ul className="mt-1 space-y-0.5">
                  {series.map((se) => (
                    <li key={se.name} className="flex items-center justify-between gap-3">
                      <span className="inline-flex min-w-0 items-center gap-1.5 opacity-85">
                        <i aria-hidden="true" className={cx("size-2 shrink-0 rounded-[2px]", se.color)} />
                        <span className="truncate">{se.name}</span>
                      </span>
                      <span className="shrink-0 font-semibold tabular-nums">{formatValue(se.data[active] ?? 0)}</span>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </div>
        )}
      </div>
      <div className={cx("mt-2 flex text-[11.5px] text-ink-3", gap)}>
        {labels.map((l, i) => (
          <span
            key={`${l}-${i}`}
            className={cx(
              "min-w-0 flex-1 whitespace-nowrap",
              scale && every > 1
                ? i === 0
                  ? "flex justify-start"
                  : i === n - 1
                    ? "flex justify-end"
                    : "flex justify-center"
                : "text-center",
            )}
          >
            {i % every === 0 || i === n - 1 ? l : ""}
          </span>
        ))}
      </div>
    </>
  );

  return (
    <figure aria-label={label} className="m-0">
      {scale ? (
        <div className="flex items-start gap-2">
          <div
            aria-hidden="true"
            data-bar-yaxis="true"
            className={cx(
              "flex shrink-0 flex-col text-right text-[11px] leading-none text-ink-3 tabular-nums",
              scale.ticks.length === 1 ? "justify-end" : "justify-between",
            )}
            style={{ height }}
          >
            {scale.ticks.map((tick, idx) => (
              <span key={idx} className="whitespace-nowrap">
                {formatTick(tick)}
              </span>
            ))}
          </div>
          <div className="min-w-0 flex-1">{plotAndAxis}</div>
        </div>
      ) : (
        plotAndAxis
      )}
      {showLegend && (
        <div className="mt-3 flex flex-wrap gap-x-[18px] gap-y-1.5 text-[12.5px] text-ink-2">
          {series.map((se) => (
            <span key={se.name} className="inline-flex items-center gap-1.5">
              <i className={cx("size-2.5 rounded-[3px]", se.color)} />
              {se.name}
            </span>
          ))}
        </div>
      )}
    </figure>
  );
}

export interface AreaChartProps {
  values: number[];
  /** Nhãn trục ngang của từng điểm (VD ngày "30/11"). */
  labels: string[];
  /** Chỉ số các điểm hiện nhãn trục; mặc định khoảng 7 nhãn rải đều. */
  ticks?: number[];
  /** Nội dung tooltip của điểm i (app tự định dạng số). */
  tip: (i: number) => ReactNode;
  /** Mô tả cho trình đọc màn hình, VD "Yêu cầu 7 ngày qua". */
  label: string;
  height?: number;
}

const W = 700;
const H = 200;

/** Đường cong trơn qua các điểm (giống bản thiết kế: Bézier, điểm điều khiển ở giữa hai điểm). */
export function areaPaths(values: number[]): { line: string; area: string; y: (v: number) => number } {
  const n = Math.max(values.length, 2);
  const lo = Math.min(...values);
  const span = Math.max(...values) - lo || 1;
  const x = (i: number) => (i / (n - 1)) * W;
  const y = (v: number) => 18 + (1 - (v - (lo - span * 0.7)) / (span * 1.9)) * 164;
  let line = `M0 ${y(values[0] ?? 0).toFixed(1)}`;
  for (let i = 1; i < values.length; i++) {
    const mx = ((x(i - 1) + x(i)) / 2).toFixed(1);
    const [a, b] = [y(values[i - 1] ?? 0).toFixed(1), y(values[i] ?? 0).toFixed(1)];
    line += `C${mx} ${a} ${mx} ${b} ${x(i).toFixed(1)} ${b}`;
  }
  return { line, area: `${line}L${W} ${H}L0 ${H}Z`, y };
}

export function AreaChart({ values, labels, ticks, tip, label, height = 104 }: AreaChartProps) {
  const n = values.length;
  const [hover, setHover] = useState<number | null>(null);
  const fillId = `area-${useId().replace(/[^\w-]/g, "")}`;
  const hv = hover !== null && hover < n ? hover : n - 1;
  // Đo vùng vẽ và tooltip để kẹp tooltip trong vùng vẽ (2.3.1); chưa đo được (jsdom, lần vẽ đầu) thì đặt như cũ.
  const plot = useRef<HTMLDivElement>(null);
  const tipBox = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState<{ w: number; tw: number; th: number } | null>(null);
  useLayoutEffect(() => {
    const g = plot.current;
    const t = tipBox.current;
    if (!g || !t) return;
    const measure = () =>
      setBox((b) => {
        const next = { w: g.clientWidth, tw: t.offsetWidth, th: t.offsetHeight };
        return b && b.w === next.w && b.tw === next.tw && b.th === next.th ? b : next;
      });
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(measure);
    ro.observe(g);
    ro.observe(t);
    return () => ro.disconnect();
  }, [hv, n]);
  if (n === 0) return null;
  const { line, area, y } = areaPaths(values);
  const pos = (i: number) => (n > 1 ? (i / (n - 1)) * 100 : 50);
  const mk = { x: `${pos(hv)}%`, y: `${(y(values[hv] ?? 0) / H) * 100}%` };
  const shown = ticks ?? Array.from(new Set(Array.from({ length: 7 }, (_, k) => Math.round((k * (n - 1)) / 6))));
  const inset = n > 1 ? `${-50 / (n - 1)}%` : "0%";
  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const step = e.key === "ArrowLeft" ? -1 : e.key === "ArrowRight" ? 1 : 0;
    if (e.key === "Home" || e.key === "End") setHover(e.key === "Home" ? 0 : n - 1);
    else if (step) setHover(Math.max(0, Math.min(n - 1, hv + step)));
    else return;
    e.preventDefault();
  };
  return (
    <div>
      <div
        role="group"
        aria-label={label}
        tabIndex={0}
        onKeyDown={onKey}
        onMouseLeave={() => setHover(null)}
        ref={plot}
        // Biểu đồ của khối hero (nền tối, hoặc mint): viền focus màu hero-accent thay cho ink của FOCUS_RING, vì ink
        // trùng màu nền hero ở giao diện sáng (1,0:1). hero-accent trên hero đạt ≥ 3:1 (2.3.1, xem tino-contrast.test).
        className="relative rounded-[10px] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-hero-accent"
        style={{ height }}
      >
        <svg
          viewBox={`0 0 ${W} ${H}`}
          preserveAspectRatio="none"
          aria-hidden="true"
          className="absolute inset-0 size-full overflow-visible"
        >
          <defs>
            <linearGradient id={fillId} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" className="[stop-color:var(--color-hero-stroke)] [stop-opacity:.36]" />
              <stop offset="1" className="[stop-color:var(--color-hero-stroke)] [stop-opacity:0]" />
            </linearGradient>
          </defs>
          <path d={`M0 18H${W}M0 100H${W}M0 182H${W}`} vectorEffect="non-scaling-stroke" className="fill-none stroke-hero-line" />
          <path d={area} fill={`url(#${fillId})`} />
          <path
            d={line}
            vectorEffect="non-scaling-stroke"
            className="fill-none stroke-hero-stroke stroke-[2.5] [stroke-linecap:round] [stroke-linejoin:round]"
          />
        </svg>
        <i className="absolute inset-y-0 w-px bg-hero-line" style={{ left: mk.x }} />
        <i
          className="absolute -mt-1.5 -ml-1.5 size-3 rounded-full bg-hero-stroke ring-5 ring-hero-dot-ring"
          style={{ left: mk.x, top: mk.y }}
        />
        <div
          role="status"
          className="pointer-events-none absolute flex items-baseline gap-2 rounded-[10px] bg-hero-tip px-2.5 py-1.5 text-[12.5px] whitespace-nowrap text-hero-tip-fg-2 shadow-[0_8px_24px_-8px_rgb(0_0_0/.35)] [&_b]:text-[13px] [&_b]:font-[650] [&_b]:text-hero-tip-fg"
          ref={tipBox}
          style={
            box && box.w > 0 && box.tw > 0
              ? placeTip({
                  x: (pos(hv) / 100) * box.w,
                  y: (y(values[hv] ?? 0) / H) * height,
                  plotW: box.w,
                  tipW: box.tw,
                  tipH: box.th,
                  preferLeft: hv >= n / 2,
                })
              : { left: mk.x, top: mk.y, translate: `${hv >= n / 2 ? "calc(-100% - 16px)" : "16px"} -50%` }
          }
        >
          {tip(hv)}
        </div>
        <div className="absolute inset-y-0 flex" style={{ left: inset, right: inset }}>
          {values.map((_, i) => (
            <span key={i} onMouseEnter={() => setHover(i)} onClick={() => setHover(i)} className="flex-1" />
          ))}
        </div>
      </div>
      <div aria-hidden="true" className="relative mt-2 h-4 text-[11.5px] text-hero-ink-2">
        {shown.map((i) => (
          <span
            key={i}
            className="absolute whitespace-nowrap"
            style={{ left: `${pos(i)}%`, translate: i === 0 ? "0 0" : i === n - 1 ? "-100% 0" : "-50% 0" }}
          >
            {labels[i]}
          </span>
        ))}
      </div>
    </div>
  );
}
