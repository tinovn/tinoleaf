// tino-ui 2.20.0 (2bc7bfb). Không sửa tay: chạy sync
import type { ReactNode } from "react";
import { Tag } from "./badge";
import { cx } from "./utils";

export interface ActionCardProps {
  /** Dải xem trước gọn ở đầu thẻ (cao ≤ 56 px, nền panel-2, bo trong; ví dụ chuỗi chip luồng). */
  preview?: ReactNode;
  /** Nhãn phân loại nhỏ; truyền chuỗi sẽ tự bọc bằng Tag, hoặc truyền ReactNode tuỳ chọn. */
  tag?: ReactNode;
  /** Chú thích ngắn đặt cạnh nhãn phân loại (ví dụ "Gửi ngay", "2 thư trong 1 ngày"). */
  meta?: ReactNode;
  /** Tiêu đề 16/600. */
  title: ReactNode;
  /** Mô tả 14 px ink-2, giới hạn tối đa 2 dòng. */
  description?: ReactNode;
  /** Một nút hành động ở chân thẻ, luôn bám đáy khi các thẻ xếp cùng hàng. */
  action: ReactNode;
  /** Căn nút chân thẻ: "full" rộng hết thẻ (mặc định) hoặc "end" canh phải. */
  actionAlign?: "full" | "end";
  className?: string;
}

/** Thẻ mẫu khởi đầu hoặc lựa chọn có nút tạo: dải xem trước gọn, nhãn, tiêu đề 16/600, mô tả tối đa 2 dòng, nút ở đáy. */
export function ActionCard({
  preview,
  tag,
  meta,
  title,
  description,
  action,
  actionAlign = "full",
  className,
}: ActionCardProps) {
  return (
    <article
      className={cx(
        "flex h-full min-w-0 flex-col rounded-card bg-panel p-5 shadow-card max-sm:p-4",
        className,
      )}
    >
      {preview && (
        <div className="mb-3.5 flex h-12 max-h-14 min-w-0 items-center gap-1 overflow-hidden rounded-xl bg-panel-2 px-2.5 text-xs text-ink-2">
          {preview}
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        {(tag || meta) && (
          <div className="mb-2 flex flex-wrap items-center gap-2">
            {typeof tag === "string" ? <Tag>{tag}</Tag> : tag}
            {meta && <span className="text-[12.5px] text-ink-3">{meta}</span>}
          </div>
        )}

        <h3 className="text-base leading-snug font-semibold tracking-[-0.01em] text-ink">{title}</h3>

        {description && (
          <p className="mt-1.5 line-clamp-2 text-sm leading-relaxed text-ink-2">{description}</p>
        )}
      </div>

      <div
        className={cx(
          "mt-auto flex pt-4",
          actionAlign === "end" ? "justify-end" : "[&>*]:w-full",
        )}
      >
        {action}
      </div>
    </article>
  );
}
