// tino-ui 2.21.0 (fb38f53). Không sửa tay: chạy sync
// Lưới thẻ của trang (2.15.0): dưới 1241 px một cột, từ 1241 px 2 cột, `cols={3}` thêm 3 cột từ 1680 px.
// Khoảng cách 20 px, thẻ cùng hàng cao bằng nhau; con rộng hết hàng bọc bằng `<PageGrid.Full>`.
import type { ReactNode } from "react";
import { cx } from "./utils";

export type PageGridCols = 2 | 3;

export interface PageGridProps {
  /** Số cột tối đa trên màn rộng: mặc định `2` (≥ 1241 px), `3` thêm mốc 3 cột từ 1680 px. */
  cols?: PageGridCols;
  children: ReactNode;
  className?: string;
}

export interface PageGridFullProps {
  children: ReactNode;
  className?: string;
}

/** Khối con trải rộng hết toàn bộ số cột của `PageGrid`. */
function PageGridFull({ children, className }: PageGridFullProps) {
  return <div className={cx("col-span-full min-w-0", className)}>{children}</div>;
}

/** Lưới thẻ trang: 1 cột (< 1241 px), 2 cột (≥ 1241 px), tuỳ chọn 3 cột (≥ 1680 px), khoảng cách 20 px, kéo cao bằng nhau. */
function PageGridRoot({ cols = 2, children, className }: PageGridProps) {
  return (
    <div
      className={cx(
        "grid grid-cols-1 items-stretch gap-5 wide:grid-cols-2 [&>*]:min-w-0 [&>section]:h-full",
        cols === 3 && "min-[1680px]:grid-cols-3",
        className,
      )}
    >
      {children}
    </div>
  );
}

export const PageGrid = Object.assign(PageGridRoot, { Full: PageGridFull });
