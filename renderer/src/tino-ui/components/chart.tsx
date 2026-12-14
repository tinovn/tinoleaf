// tino-ui 2.11.3 (424e9ec). Không sửa tay: chạy sync
// Biểu đồ của Tino v2 (DESIGN-SYSTEM §6), vẽ bằng SVG/HTML, không thư viện biểu đồ.
// - BarChart: cột chồng, lưới 4 vạch, cột bo 5 phía trên, cột cuối đậm (highlightLast).
// - AreaChart: biểu đồ vùng của khối hero (bg-hero): nét neon, vùng mờ dần, chấm + tooltip nền trắng.
//   Rê chuột, chạm, hoặc Tab rồi mũi tên trái/phải để dò từng điểm. Chữ trong tooltip do app định dạng.
import { useId, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { placeTip } from "./chart-tooltip";
import { cx } from "./utils";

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
}

export function BarChart({ labels, series, every = 1, highlightLast, height = 180, label }: BarChartProps) {
  const n = labels.length;
  const totals = labels.map((_, i) => series.reduce((sum, se) => sum + (se.data[i] ?? 0), 0));
  const max = Math.max(0, ...totals) * 1.08 || 1;
  const gap = n > 20 ? "gap-[3px]" : "gap-2";
  return (
    <figure aria-label={label} className="m-0">
      <div
        className={cx(
          "flex items-end bg-[repeating-linear-gradient(to_top,var(--color-line)_0_1px,transparent_1px_25%)]",
          gap,
        )}
        style={{ height }}
      >
        {labels.map((l, i) => (
          <span key={`${l}-${i}`} title={l} className="flex h-full flex-1 flex-col-reverse gap-0.5">
            {series.map((se, j) => (
              <i
                key={se.name}
                className={cx(
                  "block min-h-0.5",
                  j === series.length - 1 ? "rounded-t-[5px] rounded-b-[2px]" : "rounded-[2px]",
                  highlightLast && j === 0 && i < n - 1 ? "bg-brand-200" : se.color,
                )}
                style={{ height: `${((se.data[i] ?? 0) / max) * 100}%` }}
              />
            ))}
          </span>
        ))}
      </div>
      <div className={cx("mt-2 flex text-[11.5px] text-ink-3", gap)}>
        {labels.map((l, i) => (
          <span key={`${l}-${i}`} className="min-w-0 flex-1 text-center whitespace-nowrap">
            {i % every === 0 || i === n - 1 ? l : ""}
          </span>
        ))}
      </div>
      <div className="mt-3 flex flex-wrap gap-x-[18px] gap-y-1.5 text-[12.5px] text-ink-2">
        {series.map((se) => (
          <span key={se.name} className="inline-flex items-center gap-1.5">
            <i className={cx("size-2.5 rounded-[3px]", se.color)} />
            {se.name}
          </span>
        ))}
      </div>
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
