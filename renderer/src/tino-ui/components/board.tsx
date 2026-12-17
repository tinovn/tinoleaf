// tino-ui 2.18.0 (f6ac44f). Không sửa tay: chạy sync
import { Plus } from "lucide-react";
import { useLabels, useTinoLink } from "../context/tino-ui-provider";
import { DuoIcon } from "../icons/duo-icon";
import { Avatar } from "./tile";
import { cx, FOCUS_RING, TONE_CLASS, type Tone } from "./utils";

const DOT_CLASS: Record<Tone, string> = {
  ok: "bg-ok",
  warn: "bg-warn",
  bad: "bg-bad",
  info: "bg-info",
  off: "bg-off",
};

export interface BoardTask {
  id: string;
  title: string;
  code: string;
  tags: Array<[string, Tone]>;
  due: string;
  late?: boolean;
  comments?: number;
  assignee: string;
  href?: string;
}

export interface BoardColumn {
  id: string;
  title: string;
  tone: Tone;
  tasks: BoardTask[];
}

export interface BoardProps {
  columns: BoardColumn[];
  onAdd?: (columnId: string) => void;
  addLabel?: (columnTitle: string) => string;
  taskHref?: (task: BoardTask) => string;
  onTaskClick?: (task: BoardTask) => void;
  className?: string;
}

/** Bảng việc dạng cột ngang: cột nền panel-3 bo card, thẻ việc quá hạn có vạch đỏ bên trái. */
export function Board({ columns, onAdd, addLabel, taskHref, onTaskClick, className }: BoardProps) {
  const { Link } = useTinoLink();
  const labels = useLabels();
  return (
    <div className={cx("grid auto-cols-[minmax(280px,1fr)] grid-flow-col gap-3.5 overflow-x-auto pb-1.5", className)}>
      {columns.map((c) => (
        <div key={c.id} className="flex min-w-0 flex-col gap-2.5 rounded-card bg-panel-3 p-3">
          <header className="flex items-center gap-2 px-1 py-0.5">
            <i aria-hidden="true" className={cx("size-2 rounded-full", DOT_CLASS[c.tone])} />
            <b className="text-sm font-[650]">{c.title}</b>
            <span className="rounded-full bg-panel px-2 py-px text-xs font-semibold text-ink-3 tabular-nums">
              {c.tasks.length}
            </span>
            <span className="flex-1" />
            {onAdd && (
              <button
                type="button"
                aria-label={addLabel ? addLabel(c.title) : labels.addToColumn(c.title)}
                onClick={() => onAdd(c.id)}
                className={cx(
                  "grid size-7 place-items-center rounded-lg text-ink-3 hover:bg-panel hover:text-ink",
                  FOCUS_RING,
                )}
              >
                <Plus aria-hidden="true" className="size-4" strokeWidth={2.2} />
              </button>
            )}
          </header>
          {c.tasks.map((t) => {
            const href = t.href ?? taskHref?.(t);
            const cardCls = cx(
              "flex flex-col gap-2.5 rounded-[14px] bg-panel px-3.5 py-3 transition-transform hover:-translate-y-0.5",
              // Một class bóng duy nhất: để cả hai thì shadow-card đè mất vạch đỏ của việc quá hạn.
              t.late ? "shadow-[inset_3px_0_0_var(--color-bad-dot),var(--shadow-card)]" : "shadow-card",
              (href || onTaskClick) && FOCUS_RING,
            );
            const body = (
              <>
                <span className="flex flex-wrap gap-1">
                  {t.tags.map(([l, tone]) => (
                    <span key={l} className={cx("rounded-full px-2 py-0.5 text-[11.5px] font-semibold", TONE_CLASS[tone])}>
                      {l}
                    </span>
                  ))}
                </span>
                <b className="text-sm leading-[1.4] font-semibold">{t.title}</b>
                <span className="flex items-center gap-2.5 text-xs text-ink-3">
                  <span className="font-mono">{t.code}</span>
                  <span className={cx("inline-flex items-center gap-1 font-semibold", t.late && "text-bad")}>
                    <DuoIcon name="clock" className="size-3.5" />
                    {t.due}
                  </span>
                  {!!t.comments && (
                    <span className="inline-flex items-center gap-1 tabular-nums">
                      <DuoIcon name="chat" className="size-3.5" />
                      {t.comments}
                    </span>
                  )}
                  <span className="flex-1" />
                  <Avatar initials={t.assignee} size={26} />
                </span>
              </>
            );
            if (href) {
              return (
                <Link key={t.id} href={href} className={cardCls}>
                  {body}
                </Link>
              );
            }
            if (onTaskClick) {
              return (
                <button key={t.id} type="button" onClick={() => onTaskClick(t)} className={cx(cardCls, "text-left")}>
                  {body}
                </button>
              );
            }
            return (
              <article key={t.id} className={cardCls}>
                {body}
              </article>
            );
          })}
        </div>
      ))}
    </div>
  );
}
