// tino-ui 2.24.2 (f5162ce). Không sửa tay: chạy sync
import type { ReactNode } from "react";
import { cx, TONE_CLASS, type Tone } from "./utils";

export interface StatusBadgeProps {
  tone: Tone;
  children: ReactNode;
  dot?: boolean;
  className?: string;
}

/** Nhãn trạng thái dạng viên, chấm 6px, 12.5/600. */
export function StatusBadge({ tone, children, dot = true, className }: StatusBadgeProps) {
  return (
    <span
      className={cx(
        "inline-flex items-center gap-1.5 rounded-full py-[3px] pr-2.5 pl-2 text-[12.5px] font-semibold whitespace-nowrap",
        TONE_CLASS[tone],
        className,
      )}
    >
      {dot && <i aria-hidden="true" className="size-1.5 rounded-full bg-current" />}
      {children}
    </span>
  );
}

export interface TagProps {
  children: ReactNode;
  className?: string;
}

/** Thẻ phân loại phụ nền panel-3. */
export function Tag({ children, className }: TagProps) {
  return (
    <span
      className={cx(
        "rounded-full bg-panel-3 px-2 py-0.5 text-xs font-medium whitespace-nowrap text-ink-2",
        className,
      )}
    >
      {children}
    </span>
  );
}
