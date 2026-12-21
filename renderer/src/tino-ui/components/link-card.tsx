// tino-ui 2.21.0 (fb38f53). Không sửa tay: chạy sync
import type { ReactNode } from "react";
import { useTinoLink, type UILinkProps } from "../context/tino-ui-provider";
import { cx, FOCUS_RING } from "./utils";

export type LinkCardAlign = "start" | "end";

export type LinkCardProps = {
  href: string;
  /** Nhãn nhỏ phía trên tiêu đề (VD "Trang trước", "Trang sau"). */
  eyebrow?: ReactNode;
  /** Tiêu đề chính 15/600. */
  title: ReactNode;
  /** Dòng phụ 13 px ink-3 (tuỳ chọn). */
  sub?: ReactNode;
  /** Căn nội dung thẻ: "start" (trái, mặc định) hoặc "end" (phải). */
  align?: LinkCardAlign;
} & Omit<UILinkProps, "href" | "title" | "children">;

/** (2.12.0) Thẻ liên kết cả thẻ không icon (trang trước/sau của tài liệu, thẻ dẫn hướng). */
export function LinkCard({
  href,
  eyebrow,
  title,
  sub,
  align = "start",
  className,
  ...rest
}: LinkCardProps) {
  const { Link } = useTinoLink();
  return (
    <Link
      href={href}
      className={cx(
        "group flex h-full min-w-0 flex-col justify-center gap-0.5 rounded-card bg-panel p-5 no-underline shadow-card transition-colors hover:bg-panel-2 max-sm:p-4",
        align === "end" ? "items-end text-right" : "items-start text-left",
        FOCUS_RING,
        className,
      )}
      {...rest}
    >
      {eyebrow != null && (
        <span className="block max-w-full break-words text-[13px] leading-normal text-ink-3">{eyebrow}</span>
      )}
      <span className="block max-w-full break-words text-[15px] leading-snug font-semibold tracking-[-0.01em] text-ink transition-colors group-hover:text-brand-ink">
        {title}
      </span>
      {sub != null && (
        <span className="mt-0.5 block max-w-full break-words text-[13px] leading-normal text-ink-3">{sub}</span>
      )}
    </Link>
  );
}
