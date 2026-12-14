// tino-ui 2.11.3 (424e9ec). Không sửa tay: chạy sync
import type { ReactNode } from "react";
import { useLabels } from "../context/tino-ui-provider";
import { cx } from "./utils";

const barColor = (p: number): string => (p >= 90 ? "bg-bad-dot" : p >= 80 ? "bg-warn-bar" : "bg-brand");

export interface MeterProps {
  label?: string;
  /** Tên cho trình đọc màn hình khi không có nhãn hiển thị (VD thanh CPU trong một ô bảng). */
  ariaLabel?: string;
  value?: ReactNode;
  pct: number;
  className?: string;
}

/** Thanh tiến độ %: từ 80% đổi warn-bar, từ 90% đổi bad-dot. */
export function Meter({ label, ariaLabel, value, pct, className }: MeterProps) {
  const clamped = Math.min(100, Math.max(0, pct));
  return (
    <div className={cx("grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 gap-y-1.5 text-[13.5px]", className)}>
      {label && <span className="text-ink-2">{label}</span>}
      {value != null && <b className="font-semibold tabular-nums">{value}</b>}
      <span
        role="progressbar"
        aria-valuenow={Math.round(clamped)}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-label={ariaLabel ?? label}
        className="col-span-full h-1.5 overflow-hidden rounded-full bg-panel-3"
      >
        <i
          className={cx("block h-full rounded-[inherit]", barColor(pct))}
          style={{ width: `${Math.min(100, Math.max(2, pct))}%` }}
        />
      </span>
    </div>
  );
}

export interface RingProps {
  pct: number;
  size?: number;
  label?: ReactNode;
  className?: string;
}

/** Vòng tròn %: từ 80% đổi stroke-warn-bar. */
export function Ring({ pct, size = 88, label, className }: RingProps) {
  const clamped = Math.min(100, Math.max(0, pct));
  const c = 2 * Math.PI * 40;
  return (
    <span className={cx("relative shrink-0", className)} style={{ width: size, height: size }}>
      <svg viewBox="0 0 100 100" aria-hidden="true" className="size-full -rotate-90">
        <circle cx="50" cy="50" r="40" className="fill-none stroke-panel-3 stroke-[11]" />
        <circle
          cx="50"
          cy="50"
          r="40"
          className={cx(
            "fill-none stroke-[11] [stroke-linecap:round]",
            pct >= 80 ? "stroke-warn-bar" : "stroke-brand",
          )}
          strokeDasharray={`${(clamped / 100) * c} ${c}`}
        />
      </svg>
      <b className="absolute inset-0 grid place-items-center text-[19px] font-bold tracking-[-0.03em] tabular-nums">
        {label ?? `${pct}%`}
      </b>
    </span>
  );
}

const DAY_COLOR: Record<string, string> = {
  o: "bg-brand",
  w: "bg-warn-bar",
  x: "bg-bad-dot",
  "-": "bg-panel-3",
};

export interface UptimeStripProps {
  /** Mỗi ký tự là một ngày: o tốt, w chậm, x gián đoạn, - không dữ liệu. */
  days: string;
  label?: string;
  className?: string;
}

/** Dải lịch sử hoạt động theo ngày. */
export function UptimeStrip({ days, label, className }: UptimeStripProps) {
  const labels = useLabels();
  return (
    <span role="img" aria-label={label ?? labels.uptimeHistory} className={cx("flex h-[22px] gap-0.5", className)}>
      {[...days].map((d, i) => (
        <i key={i} className={cx("flex-1 rounded-[2px]", DAY_COLOR[d] ?? "bg-panel-3")} />
      ))}
    </span>
  );
}
