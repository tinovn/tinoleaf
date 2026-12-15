// tino-ui 2.15.2 (e889fca). Không sửa tay: chạy sync
import { cx, type Tone } from "./utils";

const DOT_TONE: Record<Tone, string> = {
  ok: "bg-brand",
  warn: "bg-warn-bar",
  bad: "bg-bad-dot",
  info: "bg-info",
  off: "bg-ink-4",
};

export interface StatusDotProps {
  tone: Tone;
  pulse?: boolean;
  label?: string;
  className?: string;
}

/** Chấm trạng thái 8px theo Tone; ẩn khỏi trình đọc màn hình trừ khi có label. */
export function StatusDot({ tone, pulse, label, className }: StatusDotProps) {
  return (
    <span
      role={label ? "img" : undefined}
      aria-label={label || undefined}
      aria-hidden={label ? undefined : true}
      className={cx(
        "inline-block size-2 shrink-0 rounded-full",
        DOT_TONE[tone],
        pulse && "animate-pulse",
        className,
      )}
    />
  );
}
