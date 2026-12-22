// tino-ui 2.23.0 (3f28dfe). Không sửa tay: chạy sync
import type { ReactNode } from "react";
import { useLabels } from "../context/tino-ui-provider";
import { DuoIcon, type DuoIconName } from "../icons/duo-icon";
import { Button } from "./button";
import { cx, type Tone } from "./utils";

/** Sắc thái chuẩn của Callout: chỉ dùng cho cảnh báo hoặc thông tin cần hành động, không dùng xám mờ làm gợi ý. */
export type CalloutTone = "info" | "warn" | "bad" | "ok";

const CALLOUT_BG: Record<Tone, string> = {
  ok: "bg-brand-50",
  warn: "bg-warn-bg",
  bad: "bg-bad-bg",
  info: "bg-info-bg",
  off: "bg-off-bg",
};

const CALLOUT_ICON_COLOR: Record<Tone, string> = {
  ok: "text-ok",
  warn: "text-warn",
  bad: "text-bad",
  info: "text-info",
  off: "text-off",
};

const CALLOUT_DEFAULT_ICON: Record<Tone, DuoIconName> = {
  ok: "check",
  warn: "warning",
  bad: "warning",
  info: "bell",
  off: "clock",
};

export interface CalloutProps {
  /** Sắc thái tông màu (`info` / `warn` / `bad` / `ok`; giữ `off` tương thích bí danh `Banner` cũ). */
  tone?: Tone;
  /** Icon 18 px (mặc định tự chọn theo sắc thái). */
  icon?: DuoIconName;
  title: ReactNode;
  /** Một dòng mô tả ngắn đi kèm tiêu đề. */
  text?: ReactNode;
  /** Nội dung mô tả dự phòng nếu không truyền `text`. */
  children?: ReactNode;
  /** Nút hoặc liên kết đặt bên phải. */
  action?: ReactNode;
  role?: "status" | "alert";
  className?: string;
}

/** Khối cảnh báo hoặc thông tin cần làm gì: đệm 12×16, bo 12, icon 18, tiêu đề 14/600, mô tả 13 và nút/liên kết phải. */
export function Callout({
  tone = "info",
  icon,
  title,
  text,
  children,
  action,
  role,
  className,
}: CalloutProps) {
  const body = text ?? children;
  const resolvedIcon = icon ?? CALLOUT_DEFAULT_ICON[tone];

  return (
    <div
      role={role ?? (tone === "bad" ? "alert" : "status")}
      className={cx(
        "flex flex-wrap items-center gap-x-3 gap-y-2.5 rounded-xl px-4 py-3",
        CALLOUT_BG[tone],
        className,
      )}
    >
      <div className="flex min-w-0 flex-[1_1_240px] items-start gap-2.5">
        <DuoIcon
          name={resolvedIcon}
          className={cx("mt-0.5 size-[18px] shrink-0", CALLOUT_ICON_COLOR[tone])}
        />
        <div className="min-w-0 flex-1">
          <p className="text-sm leading-snug font-semibold text-ink">{title}</p>
          {body && <p className="mt-0.5 text-[13px] leading-normal text-ink-2">{body}</p>}
        </div>
      </div>
      {action && (
        <div className="flex max-w-full shrink-0 flex-wrap items-center gap-2 max-sm:pl-7">{action}</div>
      )}
    </div>
  );
}

export type BannerProps = CalloutProps;

/** Bí danh tương thích cũ của `Callout`. */
export const Banner = Callout;

export interface EmptyStateProps {
  icon?: DuoIconName;
  title: string;
  text?: string;
  action?: ReactNode;
  className?: string;
}

/** Trạng thái rỗng: ô icon 56 nền brand-100, tiêu đề, mô tả và một nút tùy chọn. */
export function EmptyState({ icon = "inbox", title, text, action, className }: EmptyStateProps) {
  return (
    <div className={cx("flex flex-col items-center gap-2.5 px-5 py-10 text-center", className)}>
      <span className="grid size-14 place-items-center rounded-[18px] bg-brand-100 text-brand-ink">
        <DuoIcon name={icon} className="size-7" />
      </span>
      <p className="text-[15px] font-[650]">{title}</p>
      {text && <p className="max-w-[44ch] text-[13.5px] text-ink-3">{text}</p>}
      {action}
    </div>
  );
}

export interface SkeletonProps {
  className?: string;
}

/** Khung xương đang tải. */
export function Skeleton({ className }: SkeletonProps) {
  return <i aria-hidden="true" className={cx("block animate-pulse rounded-lg bg-panel-3", className)} />;
}

export interface ErrorStateProps {
  title: string;
  detail?: string;
  code?: string;
  onRetry?: () => void;
  className?: string;
}

/** Trạng thái lỗi: banner đỏ kèm mã lỗi mono và nút thử lại. */
export function ErrorState({ title, detail, code, onRetry, className }: ErrorStateProps) {
  const labels = useLabels();
  const text =
    detail || code ? (
      <>
        {detail}
        {detail && code ? " " : null}
        {code && <code className="font-mono">{labels.errorCode(code)}</code>}
      </>
    ) : undefined;

  return (
    <Banner
      tone="bad"
      icon="warning"
      title={title}
      text={text}
      className={className}
      action={
        onRetry && (
          <Button kind="secondary" size="sm" onClick={onRetry}>
            {labels.retry}
          </Button>
        )
      }
    />
  );
}
