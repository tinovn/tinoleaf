// tino-ui 2.12.0 (b5a9cca). Không sửa tay: chạy sync
import type { ReactNode } from "react";
import { useTinoLink } from "../context/tino-ui-provider";
import type { DuoIconName } from "../icons/duo-icon";
import { Tag } from "./badge";
import { IconTile } from "./tile";
import { cx, FOCUS_RING, type Hue } from "./utils";

export interface ItemCardProps {
  icon: DuoIconName;
  hue?: Hue;
  /** Tên mục 15/600. */
  title: ReactNode;
  /** Nhãn phân loại cạnh tên (chuỗi tự bọc bằng Tag, hoặc truyền ReactNode tuỳ chọn). */
  tag?: ReactNode;
  /** Dòng phụ 13 px ink-3, cắt một dòng. */
  sub?: ReactNode;
  /** Hành động đặt bên phải thẻ. */
  action?: ReactNode;
  /** Liên kết tuỳ chọn: khi không có `action` cả thẻ là liên kết; khi có `action` chỉ tiêu đề là liên kết. */
  href?: string;
  className?: string;
}

/** Thẻ một mục phẳng (không lồng trong thẻ khác): IconTile 40, tên 15/600 + Tag, dòng phụ 13 cắt 1 dòng, hành động phải. */
export function ItemCard({
  icon,
  hue = "slate",
  title,
  tag,
  sub,
  action,
  href,
  className,
}: ItemCardProps) {
  const { Link } = useTinoLink();
  const wholeLink = Boolean(href && !action);

  const titleNode =
    href && action ? (
      <Link
        href={href}
        className={cx(
          "min-w-0 truncate text-[15px] leading-snug font-semibold tracking-[-0.01em] text-ink hover:text-brand-ink",
          FOCUS_RING,
        )}
      >
        {title}
      </Link>
    ) : (
      <p className="min-w-0 truncate text-[15px] leading-snug font-semibold tracking-[-0.01em] text-ink">
        {title}
      </p>
    );

  const inner = (
    <>
      <IconTile icon={icon} hue={hue} size={40} />
      <div className="min-w-0 flex-[1_1_200px]">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          {titleNode}
          {typeof tag === "string" ? <Tag>{tag}</Tag> : tag}
        </div>
        {sub && <p className="mt-0.5 truncate text-[13px] leading-normal text-ink-3">{sub}</p>}
      </div>
      {action && (
        <div className="flex max-w-full shrink-0 flex-wrap items-center gap-2 max-sm:ml-auto">{action}</div>
      )}
    </>
  );

  const cls = cx(
    "flex min-w-0 flex-wrap items-center gap-x-3.5 gap-y-3 rounded-card bg-panel p-5 shadow-card max-sm:p-4",
    wholeLink && "transition-colors hover:bg-panel-2",
    wholeLink && FOCUS_RING,
    className,
  );

  return wholeLink && href ? (
    <Link href={href} className={cls}>
      {inner}
    </Link>
  ) : (
    <div className={cls}>{inner}</div>
  );
}
