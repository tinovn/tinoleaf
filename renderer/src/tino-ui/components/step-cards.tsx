// tino-ui 2.24.2 (f5162ce). Không sửa tay: chạy sync
import type { ReactNode } from "react";
import { cx } from "./utils";

export interface StepCardItem {
  key?: string;
  title: ReactNode;
  description?: ReactNode;
}

export interface StepCardsProps {
  /** Tiêu đề nhóm bước đặt ngoài lưới (không lồng thẻ trong thẻ). */
  title?: ReactNode;
  /** Một dòng mô tả ngắn đặt dưới tiêu đề nhóm (tối đa một dòng theo luật trang). */
  sub?: ReactNode;
  steps: StepCardItem[];
  /** Số cột trên màn hình rộng (2–4; mặc định tự chọn theo số bước). Dưới 768 px luôn một cột. */
  columns?: 2 | 3 | 4;
  className?: string;
}

const STEP_GRID: Record<2 | 3 | 4, string> = {
  2: "grid-cols-2 max-md:grid-cols-1",
  3: "grid-cols-3 max-md:grid-cols-1",
  4: "grid-cols-4 max-lg:grid-cols-2 max-md:grid-cols-1",
};

/** Lưới 2–4 bước giải thích "Cách hoạt động": vòng số 28 px, tiêu đề 15/600, mô tả 14 ink-3, không lồng thẻ. */
export function StepCards({ title, sub, steps, columns, className }: StepCardsProps) {
  const cols: 2 | 3 | 4 = columns ?? (steps.length <= 2 ? 2 : steps.length === 3 ? 3 : 4);

  return (
    <section className={cx("min-w-0", className)}>
      {(title || sub) && (
        <header className="mb-3">
          {title && (
            <h2 className="text-[15px] leading-snug font-semibold tracking-[-0.01em] text-ink">{title}</h2>
          )}
          {sub && <p className={cx("text-[13px] leading-normal text-ink-3", Boolean(title) && "mt-0.5")}>{sub}</p>}
        </header>
      )}
      <ol className={cx("grid gap-4", STEP_GRID[cols])}>
        {steps.map((step, i) => (
          <li
            key={step.key ?? String(i)}
            className="flex h-full min-w-0 flex-col rounded-card bg-panel p-5 shadow-card max-sm:p-4"
          >
            <div className="flex items-center gap-2.5">
              <span className="grid size-7 shrink-0 place-items-center rounded-full bg-brand-100 text-[13px] font-semibold text-brand-ink tabular-nums">
                {i + 1}
              </span>
              <h3 className="min-w-0 text-[15px] leading-snug font-semibold tracking-[-0.01em] text-ink">
                {step.title}
              </h3>
            </div>
            {step.description && (
              <p className="mt-2 text-sm leading-relaxed text-ink-3">{step.description}</p>
            )}
          </li>
        ))}
      </ol>
    </section>
  );
}
