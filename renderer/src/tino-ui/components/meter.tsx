// tino-ui 2.19.1 (994cf40). Không sửa tay: chạy sync
import type { ReactNode } from "react";
import { useLabels } from "../context/tino-ui-provider";
import { cx, type Tone } from "./utils";

const TONE_BAR: Record<Tone, string> = {
  ok: "bg-brand",
  warn: "bg-warn-bar",
  bad: "bg-bad-dot",
  info: "bg-info",
  off: "bg-off",
};

function barColor(p: number, invert?: boolean, tone?: Tone): string {
  if (tone) return TONE_BAR[tone];
  if (invert) return p <= 10 ? "bg-bad-dot" : p <= 20 ? "bg-warn-bar" : "bg-brand";
  return p >= 90 ? "bg-bad-dot" : p >= 80 ? "bg-warn-bar" : "bg-brand";
}

export interface MeterProps {
  label?: string;
  /** Tên cho trình đọc màn hình khi không có nhãn hiển thị (VD thanh CPU trong một ô bảng). */
  ariaLabel?: string;
  value?: ReactNode;
  pct: number;
  /** (2.12.0) Đảo ngưỡng màu cho nghĩa "đầy là tốt" (VD tồn kho): ≤ 10% đỏ, ≤ 20% hổ phách, > 20% xanh. */
  invert?: boolean;
  /** (2.12.0) Chỉ định cố định sắc thái màu thanh, ưu tiên hơn ngưỡng tự động và `invert`. */
  tone?: Tone;
  className?: string;
}

/** Thanh tiến độ %: bằng 0 không vẽ phần màu, giữ sàn 2% khi 0 < pct < 2; mặc định từ 80% đổi warn-bar, từ 90% đổi bad-dot; bật `invert` cho nghĩa "đầy là tốt" hoặc cố định `tone`. */
export function Meter({ label, ariaLabel, value, pct, invert, tone, className }: MeterProps) {
  const clamped = Math.min(100, Math.max(0, pct));
  const fillWidth = clamped <= 0 ? 0 : Math.max(2, clamped);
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
        {fillWidth > 0 && (
          <i
            className={cx("block h-full rounded-[inherit]", barColor(pct, invert, tone))}
            style={{ width: `${fillWidth}%` }}
          />
        )}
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
