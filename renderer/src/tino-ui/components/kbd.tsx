// tino-ui 2.20.0 (2bc7bfb). Không sửa tay: chạy sync
import type { HTMLAttributes, ReactNode } from "react";
import { cx } from "./utils";

export type KbdProps = {
  children: ReactNode;
  className?: string;
} & HTMLAttributes<HTMLElement>;

/** Nhãn phím tắt chữ mono. */
export function Kbd({ children, className, ...rest }: KbdProps) {
  return (
    <kbd
      className={cx(
        "rounded-[7px] bg-panel px-[7px] py-[3px] font-mono text-[11px] text-ink-3 ring-1 ring-line ring-inset",
        className,
      )}
      {...rest}
    >
      {children}
    </kbd>
  );
}
