// tino-ui 2.23.0 (3f28dfe). Không sửa tay: chạy sync
import type { ReactNode } from "react";
import { useTinoLink } from "../context/tino-ui-provider";
import type { DuoIconName } from "../icons/duo-icon";
import { StatusBadge } from "./badge";
import { Avatar, IconTile } from "./tile";
import { cx, FOCUS_RING, type Hue, type Tone } from "./utils";

export interface LeadProps {
  icon?: DuoIconName;
  hue?: Hue;
  initials?: string;
  title: ReactNode;
  sub?: ReactNode;
  mono?: boolean;
  className?: string;
}

/** Ô đầu hàng: icon 2 lớp hoặc avatar kèm 2 dòng chữ. */
export function Lead({ icon, hue, initials, title, sub, mono, className }: LeadProps) {
  return (
    <span className={cx("flex max-w-full min-w-0 items-center gap-3", className)}>
      {icon ? (
        <IconTile icon={icon} hue={hue} />
      ) : initials ? (
        <Avatar initials={initials} hue={hue} />
      ) : null}
      <span className="min-w-0">
        <b className={cx("block truncate text-sm font-semibold", mono && "font-mono")}>{title}</b>
        {sub && <small className="mt-px block truncate text-[12.5px] text-ink-3">{sub}</small>}
      </span>
    </span>
  );
}

export interface ListCardItem {
  key?: string;
  icon: DuoIconName;
  hue?: Hue;
  title: ReactNode;
  sub?: ReactNode;
  right?: ReactNode;
  badge?: [Tone, string];
  href?: string;
}

export interface ListCardProps {
  title: string;
  link?: ReactNode;
  items: ListCardItem[];
  className?: string;
}

/** Thẻ danh sách các mục có icon, tiêu đề 2 dòng, số bên phải hoặc nhãn trạng thái. */
export function ListCard({ title, link, items, className }: ListCardProps) {
  const { Link } = useTinoLink();
  return (
    <section className={cx("min-w-0 overflow-hidden rounded-card bg-panel shadow-card", className)}>
      <header className="flex flex-wrap items-center justify-between gap-3 px-5 pt-5 pb-3 max-sm:px-4 max-sm:pt-4">
        <h2 className="text-[15px] leading-snug font-semibold tracking-[-0.01em] text-ink">{title}</h2>
        {link}
      </header>
      {items.map((it, i) => {
        const key = it.key ?? String(i);
        const body = (
          <>
            <IconTile icon={it.icon} hue={it.hue} />
            <span className="min-w-0 flex-1">
              <b className="block truncate text-sm font-semibold">{it.title}</b>
              {it.sub && <small className="mt-px block truncate text-[12.5px] text-ink-3">{it.sub}</small>}
            </span>
            {it.right != null && (
              <span className="shrink-0 text-[13px] font-semibold text-ink-2 tabular-nums">{it.right}</span>
            )}
            {it.badge && (
              <StatusBadge tone={it.badge[0]} dot={false}>
                {it.badge[1]}
              </StatusBadge>
            )}
          </>
        );
        return it.href ? (
          <Link
            key={key}
            href={it.href}
            className={cx(
              "flex items-center gap-3 border-t border-line px-5 py-3 transition-colors hover:bg-panel-2 max-sm:px-4",
              FOCUS_RING,
            )}
          >
            {body}
          </Link>
        ) : (
          <div key={key} className="flex items-center gap-3 border-t border-line px-5 py-3 max-sm:px-4">
            {body}
          </div>
        );
      })}
    </section>
  );
}
