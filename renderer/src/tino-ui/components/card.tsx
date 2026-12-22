// tino-ui 2.22.1 (5dbf3c0). Không sửa tay: chạy sync
import { ChevronRight } from "lucide-react";
import type { CSSProperties, ReactNode } from "react";
import { useTinoLink } from "../context/tino-ui-provider";
import { DUO, DuoIcon, type DuoIconName } from "../icons/duo-icon";
import { IconTile } from "./tile";
import { cx, FOCUS_RING, TONE_CLASS, type Hue, type Tone } from "./utils";

export interface CardProps {
  title?: ReactNode;
  sub?: ReactNode;
  /** Icon 20 px đặt trước tiêu đề (tên DuoIcon hoặc phần tử tuỳ chọn). */
  icon?: DuoIconName | ReactNode;
  /** Hành động bên phải đầu thẻ (giữ tương thích cũ; ưu tiên `actions` nếu truyền cả hai). */
  action?: ReactNode;
  /** Hành động bên phải đầu thẻ, căn giữa với đầu thẻ. */
  actions?: ReactNode;
  /** Kẻ đường phân cách mảnh giữa đầu thẻ và thân thẻ (mặc định không kẻ). */
  divider?: boolean;
  children: ReactNode;
  className?: string;
  flush?: boolean;
}

function renderCardIcon(icon: DuoIconName | ReactNode) {
  if (icon == null) return null;
  if (typeof icon === "string" && icon in DUO) {
    return <DuoIcon name={icon as DuoIconName} className="size-5 shrink-0 text-brand-ink" />;
  }
  return <span className="grid size-5 shrink-0 place-items-center text-ink-2 [&>svg]:size-5">{icon}</span>;
}

/** Thẻ nội dung nền panel, đệm 20 px (16 px dưới 640 px), đầu thẻ gọn một hàng. */
export function Card({
  title,
  sub,
  icon,
  action,
  actions,
  divider = false,
  children,
  className,
  flush,
}: CardProps) {
  const rightSlot = actions ?? action;
  const hasHeader = Boolean(title || sub || rightSlot);
  const iconNode = title ? renderCardIcon(icon) : null;

  return (
    <section className={cx("flex min-w-0 flex-col overflow-hidden rounded-card bg-panel shadow-card", className)}>
      {hasHeader && (
        <header
          className={cx(
            "flex flex-wrap items-center justify-between gap-x-3 gap-y-2 px-5 pt-5 pb-3 max-sm:px-4 max-sm:pt-4",
            divider && "border-b border-line",
          )}
        >
          <div className="min-w-[min(100%,140px)] flex-1">
            {title && (
              <h2 className="flex items-center gap-2 text-[15px] leading-snug font-semibold tracking-[-0.01em] text-ink">
                {iconNode}
                <span className="min-w-0">{title}</span>
              </h2>
            )}
            {sub && <p className={cx("text-[13px] leading-normal text-ink-3", Boolean(title) && "mt-0.5")}>{sub}</p>}
          </div>
          {rightSlot && (
            <div className="flex max-w-full min-w-0 shrink-0 flex-wrap items-center gap-2">{rightSlot}</div>
          )}
        </header>
      )}
      <div
        className={cx(
          "flex-1",
          !flush && cx("px-5 pb-5 max-sm:px-4 max-sm:pb-4", !hasHeader ? "pt-5 max-sm:pt-4" : divider && "pt-3"),
        )}
      >
        {children}
      </div>
    </section>
  );
}

export interface CardLinkProps {
  href: string;
  children: ReactNode;
  className?: string;
}

/** Liên kết góc thẻ kèm mũi tên phải. */
export function CardLink({ href, children, className }: CardLinkProps) {
  const { Link } = useTinoLink();
  return (
    <Link
      href={href}
      className={cx(
        "inline-flex items-center gap-0.5 text-[13.5px] font-semibold whitespace-nowrap text-brand-ink hover:text-ink",
        FOCUS_RING,
        className,
      )}
    >
      {children}
      <ChevronRight aria-hidden="true" className="size-4" strokeWidth={2} />
    </Link>
  );
}

export interface KpiProps {
  label: string;
  value: ReactNode;
  icon: DuoIconName;
  hue: Hue;
  chip?: string;
  tone?: Tone;
  note?: string;
  href?: string;
  /** (2.22.0) Đường xu hướng thu nhỏ (VD `<Sparkline />`): đặt bên phải ở thẻ rộng, xuống thành dải ngang ở thẻ hẹp. */
  sparkline?: ReactNode;
  className?: string;
}

/** Thẻ số liệu: ô icon 36, nhãn 12.5, giá trị co cỡ theo bề rộng thẻ (tối đa 21/650 tabular-nums) và dòng chip/ghi chú. */
export function Kpi({ label, value, icon, hue, chip, tone = "off", note, href, sparkline, className }: KpiProps) {
  const { Link } = useTinoLink();
  const cls = cx(
    "@container/kpi flex min-w-0 flex-col justify-between gap-2.5 rounded-card bg-panel p-5 shadow-card transition-transform duration-200 hover:-translate-y-0.5 max-sm:p-4",
    href && FOCUS_RING,
    className,
  );
  const metricRow = (
    <div className="flex min-w-0 flex-col items-start gap-2 @min-[168px]/kpi:flex-row @min-[168px]/kpi:items-center @min-[168px]/kpi:gap-3">
      <IconTile icon={icon} hue={hue} />
      <div className="w-full min-w-0 @min-[168px]/kpi:w-auto @min-[168px]/kpi:flex-1">
        <p className="break-words text-[12.5px] leading-snug font-medium text-ink-3 max-md:text-xs">{label}</p>
        <p className="text-[clamp(15px,13cqi,21px)] leading-tight font-[650] tracking-[-0.03em] whitespace-nowrap tabular-nums">
          {value}
        </p>
      </div>
    </div>
  );
  const content = (
    <>
      {sparkline ? (
        <div className="flex min-w-0 flex-col gap-2.5 @min-[280px]/kpi:flex-row @min-[280px]/kpi:items-center @min-[280px]/kpi:justify-between @min-[280px]/kpi:gap-3">
          <div className="min-w-0 @min-[280px]/kpi:flex-1">{metricRow}</div>
          <div
            data-kpi-sparkline="true"
            className="h-7 w-full shrink-0 @min-[280px]/kpi:h-8 @min-[280px]/kpi:w-20 [&>svg]:h-full! [&>svg]:w-full!"
          >
            {sparkline}
          </div>
        </div>
      ) : (
        metricRow
      )}
      <p className="flex min-h-5 min-w-0 items-start gap-2 text-xs text-ink-3">
        {chip && (
          <span className={cx("shrink-0 rounded-full px-2 py-0.5 font-semibold", TONE_CLASS[tone])}>
            {chip}
          </span>
        )}
        {note && <span className="mt-0.5 line-clamp-2 min-w-0 flex-1 break-words">{note}</span>}
      </p>
    </>
  );
  return href ? (
    <Link href={href} className={cls}>
      {content}
    </Link>
  ) : (
    <div className={cls}>{content}</div>
  );
}

export interface KpiGridProps {
  children: ReactNode;
  /** (2.12.0) Bề rộng tối thiểu mỗi cột (px hoặc chuỗi CSS, VD 220 hoặc "14rem"). Khi truyền, lưới tự chia cột
   *  bằng auto-fit thay vì cố định 4/2 cột. */
  minColumnWidth?: number | string;
  className?: string;
}

/** Lưới 4 thẻ số (2 cột từ 900px trở xuống), hoặc tự chia cột theo `minColumnWidth`. */
export function KpiGrid({ children, minColumnWidth, className }: KpiGridProps) {
  if (minColumnWidth !== undefined) {
    const minWidth = typeof minColumnWidth === "number" ? `${minColumnWidth}px` : minColumnWidth;
    return (
      <div
        style={{ "--kpi-min": minWidth } as CSSProperties}
        className={cx("grid grid-cols-[repeat(auto-fit,minmax(min(100%,var(--kpi-min)),1fr))] gap-4", className)}
      >
        {children}
      </div>
    );
  }
  return <div className={cx("grid grid-cols-4 gap-4 max-[900px]:grid-cols-2", className)}>{children}</div>;
}
