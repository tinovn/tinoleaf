// tino-ui 2.15.0 (5884dcc). Không sửa tay: chạy sync
import { useState, type KeyboardEvent } from "react";
import { cx, FOCUS_RING } from "./utils";

export interface LineSeries {
  name: string;
  /** Class nét SVG, VD "stroke-brand", "stroke-warn-bar". */
  color: string;
  /** Class nền cho chấm chú thích và điểm đánh dấu, VD "bg-brand". */
  dot?: string;
  values: number[];
}

export interface LineChartProps {
  series: LineSeries[];
  labels: string[];
  label: string;
  height?: number;
  format?: (v: number) => string;
  className?: string;
}

export interface SparklineProps {
  values: number[];
  /** Class nét SVG, VD "stroke-brand". */
  color?: string;
  height?: number;
  label?: string;
  className?: string;
}

const W = 700;
const H = 200;
const PAD_Y = 12;
const SW = 100;
const SH = 32;
const SPAD = 3;

const dotClass = (s: LineSeries) => s.dot ?? s.color.replace(/^stroke-/, "bg-");
const defaultFormat = (v: number) => String(v);

/** Biểu đồ đường SVG nhiều chuỗi với lưới 4 vạch, dò điểm bằng chuột/chạm/phím mũi tên và tooltip. */
export function LineChart({ series, labels, label, height = 180, format = defaultFormat, className }: LineChartProps) {
  const n = labels.length;
  const [hover, setHover] = useState<number | null>(null);
  if (n === 0 || series.length === 0) return null;

  const hv = hover !== null && hover < n ? hover : n - 1;
  const nums = series.flatMap((s) => s.values.slice(0, n).filter((v) => Number.isFinite(v)));
  const lo = nums.length > 0 ? Math.min(0, ...nums) : 0;
  const hiRaw = nums.length > 0 ? Math.max(...nums) : 1;
  const span = (hiRaw > lo ? hiRaw * 1.08 : lo + 1) - lo || 1;
  const x = (i: number) => (n > 1 ? (i / (n - 1)) * W : W / 2);
  const y = (v: number) => PAD_Y + (1 - (v - lo) / span) * (H - PAD_Y * 2);
  const pos = (i: number) => (n > 1 ? (i / (n - 1)) * 100 : 50);
  const inset = n > 1 ? `${-50 / (n - 1)}%` : "0%";
  const shown =
    n <= 7
      ? labels.map((_, i) => i)
      : Array.from(new Set(Array.from({ length: 7 }, (_, k) => Math.round((k * (n - 1)) / 6))));

  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const step = e.key === "ArrowLeft" ? -1 : e.key === "ArrowRight" ? 1 : 0;
    if (e.key === "Home" || e.key === "End") setHover(e.key === "Home" ? 0 : n - 1);
    else if (step) setHover(Math.max(0, Math.min(n - 1, hv + step)));
    else return;
    e.preventDefault();
  };

  return (
    <figure aria-label={label} className={cx("m-0", className)}>
      <div
        role="group"
        aria-label={label}
        tabIndex={0}
        onKeyDown={onKey}
        onMouseLeave={() => setHover(null)}
        className={cx(
          "relative rounded-[10px] bg-[repeating-linear-gradient(to_top,var(--color-line)_0_1px,transparent_1px_25%)]",
          FOCUS_RING,
        )}
        style={{ height }}
      >
        <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-hidden="true" className="absolute inset-0 size-full overflow-visible">
          {series.map((s) => {
            const pts = labels
              .map((_, i) => {
                const v = s.values[i];
                return v !== undefined && Number.isFinite(v) ? `${x(i).toFixed(1)},${y(v).toFixed(1)}` : null;
              })
              .filter((p): p is string => p !== null)
              .join(" ");
            return (
              <polyline
                key={s.name}
                points={pts}
                fill="none"
                strokeWidth={2}
                strokeLinecap="round"
                strokeLinejoin="round"
                vectorEffect="non-scaling-stroke"
                className={s.color}
              />
            );
          })}
        </svg>
        <i aria-hidden="true" className="pointer-events-none absolute inset-y-0 w-px bg-line-2" style={{ left: `${pos(hv)}%` }} />
        {series.map((s) => {
          const v = s.values[hv];
          if (v === undefined || !Number.isFinite(v)) return null;
          return (
            <i
              key={s.name}
              aria-hidden="true"
              className={cx("pointer-events-none absolute -mt-1.5 -ml-1.5 size-3 rounded-full ring-2 ring-panel", dotClass(s))}
              style={{ left: `${pos(hv)}%`, top: `${(y(v) / H) * 100}%` }}
            />
          );
        })}
        <div
          role="status"
          className="pointer-events-none absolute top-2 z-10 rounded-[10px] bg-tip px-2.5 py-1.5 text-xs whitespace-nowrap text-tip-fg shadow-pop"
          style={{ left: `${pos(hv)}%`, translate: hv >= n / 2 ? "calc(-100% - 12px) 0" : "12px 0" }}
        >
          <p className="font-semibold">{labels[hv]}</p>
          <ul className="mt-1 space-y-0.5">
            {series.map((s) => {
              const v = s.values[hv];
              return (
                <li key={s.name} className="flex items-center justify-between gap-3">
                  <span className="inline-flex items-center gap-1.5 opacity-85">
                    <i aria-hidden="true" className={cx("size-2 rounded-full", dotClass(s))} />
                    {s.name}
                  </span>
                  <span className="font-mono font-semibold tabular-nums">
                    {v !== undefined && Number.isFinite(v) ? format(v) : "—"}
                  </span>
                </li>
              );
            })}
          </ul>
        </div>
        <div className="absolute inset-y-0 flex" style={{ left: inset, right: inset }}>
          {labels.map((_, i) => (
            <span key={i} onMouseEnter={() => setHover(i)} onClick={() => setHover(i)} className="flex-1" />
          ))}
        </div>
      </div>
      <div aria-hidden="true" className="relative mt-2 h-4 text-[11.5px] text-ink-3">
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
      <div className="mt-3 flex flex-wrap gap-x-[18px] gap-y-1.5 text-[12.5px] text-ink-2">
        {series.map((s) => (
          <span key={s.name} className="inline-flex items-center gap-1.5">
            <i aria-hidden="true" className={cx("size-2.5 rounded-full", dotClass(s))} />
            {s.name}
          </span>
        ))}
      </div>
    </figure>
  );
}

/** Đường xu hướng nhỏ một polyline; mặc định aria-hidden trừ khi truyền label. */
export function Sparkline({ values, color = "stroke-brand", height = 32, label, className }: SparklineProps) {
  if (values.length === 0) return null;
  const lo = Math.min(...values);
  const span = Math.max(...values) - lo || 1;
  const pts =
    values.length === 1
      ? `0,${(SH / 2).toFixed(1)} ${SW},${(SH / 2).toFixed(1)}`
      : values
          .map((v, i) => `${((i / (values.length - 1)) * SW).toFixed(1)},${(SPAD + (1 - (v - lo) / span) * (SH - SPAD * 2)).toFixed(1)}`)
          .join(" ");
  return (
    <svg
      viewBox={`0 0 ${SW} ${SH}`}
      preserveAspectRatio="none"
      role={label ? "img" : undefined}
      aria-label={label || undefined}
      aria-hidden={label ? undefined : true}
      className={cx("block w-full overflow-visible", className)}
      style={{ height }}
    >
      <polyline points={pts} fill="none" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" className={color} />
    </svg>
  );
}
