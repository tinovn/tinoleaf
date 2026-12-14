// tino-ui 2.11.3 (424e9ec). Không sửa tay: chạy sync
import type { ButtonHTMLAttributes, ReactNode } from "react";
import { cx, FOCUS_RING } from "./utils";

export type ButtonKind = "primary" | "secondary" | "danger" | "ghost";
export type ButtonSize = "sm" | "md" | "lg";

// 2.8.0: nút chính nền brand-fill chữ trắng (5,04:1, hover 6,56:1). Nút khoá: nền panel-3 chữ ink-3 (4,7:1 sáng,
// 5,73:1 tối), không làm mờ cả nút (opacity-40 cũ: nút xanh nhạt chữ nhạt khó đọc); app truyền `title` để nói vì sao khoá.
const BTN_KIND: Record<ButtonKind, string> = {
  primary: "bg-brand-fill text-on-brand shadow-btn hover:bg-brand-fill-hover disabled:bg-panel-3",
  secondary: "bg-panel text-ink shadow-ctl hover:text-brand-ink disabled:bg-panel-3",
  danger: "bg-bad-bg text-bad hover:bg-bad hover:text-panel disabled:bg-panel-3",
  ghost: "text-ink-2 hover:bg-panel-3 hover:text-ink disabled:bg-transparent",
};

const BTN_SIZE: Record<ButtonSize, string> = {
  sm: "h-8 px-3 text-[13px]",
  md: "h-10 px-4 text-sm",
  lg: "h-12 px-5 text-[15px]",
};

export type ButtonProps = {
  kind?: ButtonKind;
  size?: ButtonSize;
  icon?: ReactNode;
} & ButtonHTMLAttributes<HTMLButtonElement>;

/** Nút thao tác: cao 40 (sm 32, lg 48), viên, 14/600. */
export function Button({
  kind = "primary",
  size = "md",
  icon,
  children,
  className,
  type = "button",
  ...rest
}: ButtonProps) {
  return (
    <button
      type={type}
      className={cx(
        "inline-flex items-center justify-center gap-2 rounded-ctl font-semibold whitespace-nowrap transition-colors duration-200 disabled:cursor-not-allowed disabled:text-ink-3 disabled:shadow-none",
        FOCUS_RING,
        BTN_SIZE[size],
        BTN_KIND[kind],
        className,
      )}
      {...rest}
    >
      {icon}
      {children}
    </button>
  );
}

export type IconButtonProps = {
  label: string;
  badge?: ReactNode;
  /** (2.6.0) Phần đọc của huy hiệu, nối sau `label` bằng dấu phẩy, VD "2 chưa đọc" → "Thông báo, 2 chưa đọc".
   *  `false`: không nối gì (nhãn đã nói số). Bỏ trống: như cũ, huy hiệu là số/chuỗi thì nối "label badge". */
  badgeLabel?: string | false;
} & ButtonHTMLAttributes<HTMLButtonElement>;

function iconButtonName(label: string, badge: ReactNode, badgeLabel: string | false | undefined): string {
  if (badgeLabel === false || badge == null) return label;
  if (badgeLabel !== undefined) return badgeLabel ? `${label}, ${badgeLabel}` : label;
  return typeof badge === "number" || typeof badge === "string" ? `${label} ${badge}` : label;
}

/** Nút tròn 42 trên thanh trên, tự đổi màu theo khung khách/nhân viên qua token frame-*. */
export function IconButton({
  label,
  children,
  badge,
  badgeLabel,
  className,
  type = "button",
  ...rest
}: IconButtonProps) {
  return (
    <button
      type={type}
      aria-label={iconButtonName(label, badge, badgeLabel)}
      className={cx(
        "group relative grid size-[42px] shrink-0 place-items-center rounded-full bg-frame-ctl text-frame-ink-2 hover:text-frame-ink",
        FOCUS_RING,
        className,
      )}
      {...rest}
    >
      {children}
      {badge != null && (
        <i aria-hidden="true" className="absolute -top-0.5 -right-0.5 h-[18px] min-w-[18px] rounded-full bg-brand-fill px-[5px] text-[10.5px] leading-[18px] font-bold text-on-brand not-italic tabular-nums ring-2 ring-frame-bg">
          {badge}
        </i>
      )}
      <span
        role="tooltip"
        className="pointer-events-none absolute top-[calc(100%+8px)] left-1/2 z-50 hidden -translate-x-1/2 rounded-[10px] bg-tip px-3 py-[7px] text-[13px] font-medium whitespace-nowrap text-tip-fg group-hover:block"
      >
        {label}
      </span>
    </button>
  );
}
