// tino-ui 2.24.2 (f5162ce). Không sửa tay: chạy sync
import { useId, type ReactNode } from "react";
import { useLabels } from "../context/tino-ui-provider";
import { cx } from "./utils";

export interface DangerZoneRow {
  title: ReactNode;
  text?: ReactNode;
  action: ReactNode;
}

export interface DangerZoneProps {
  title?: ReactNode;
  rows: DangerZoneRow[];
  className?: string;
}

/** Thẻ chứa các thao tác nguy hiểm không thể hoàn tác, viền nhấn màu bad. */
export function DangerZone({ title, rows, className }: DangerZoneProps) {
  const labels = useLabels();
  const headingId = useId();

  return (
    <section
      aria-labelledby={headingId}
      className={cx("min-w-0 overflow-hidden rounded-card bg-panel shadow-card ring-1 ring-bad/25", className)}
    >
      <header className="px-5 pt-[18px] pb-3.5">
        <h2 id={headingId} className="text-base font-[650] tracking-[-0.01em] text-bad">
          {title ?? labels.dangerZone}
        </h2>
      </header>
      <div className="px-5 pb-3">
        {rows.map((row, i) => (
          <div
            key={typeof row.title === "string" ? row.title : i}
            className="flex flex-wrap items-center justify-between gap-x-5 gap-y-2.5 border-t border-line py-3.5 first:border-t-0"
          >
            <div className="min-w-0 flex-[1_1_260px]">
              <p className="text-sm font-semibold text-ink">{row.title}</p>
              {row.text && <p className="mt-0.5 text-[13px] leading-normal text-ink-3">{row.text}</p>}
            </div>
            <div className="shrink-0">{row.action}</div>
          </div>
        ))}
      </div>
    </section>
  );
}
