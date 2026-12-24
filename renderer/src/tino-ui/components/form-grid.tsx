// tino-ui 2.24.1 (52c5a77). Không sửa tay: chạy sync
// Lưới trường trong biểu mẫu hoặc thẻ (2.15.0): 1 cột dưới 768 px, 2 cột từ 768 px (`md:grid-cols-2`),
// gap-x 20 px, gap-y 16 px; trường trải hết ô (không max-w).
// Con rộng hết hàng dùng `<FormGrid.Full>`; hàng nút đặt cuối cùng, canh trái, rộng hết hàng dùng `<FormGrid.Actions>`.
// `FieldRow` (nhãn trái, điều khiển phải) giữ nguyên cho trang cài đặt dạng danh sách.
import type { ReactNode } from "react";
import { cx } from "./utils";

export interface FormGridProps {
  children: ReactNode;
  className?: string;
}

export interface FormGridFullProps {
  children: ReactNode;
  className?: string;
}

export interface FormGridActionsProps {
  children: ReactNode;
  className?: string;
}

/** Trường hoặc khối con trải rộng hết hàng trong `FormGrid`. */
function FormGridFull({ children, className }: FormGridFullProps) {
  return <div className={cx("col-span-full min-w-0", className)}>{children}</div>;
}

/** Hàng nút ở dưới cùng của `FormGrid`, canh trái và rộng hết hàng. */
function FormGridActions({ children, className }: FormGridActionsProps) {
  return (
    <div className={cx("col-span-full flex flex-wrap items-center justify-start gap-2.5 pt-1", className)}>
      {children}
    </div>
  );
}

/** Lưới trường biểu mẫu: `md:grid-cols-2`, khoảng cách ngang 20 px (`gap-x-5`), dọc 16 px (`gap-y-4`), con trải hết ô. */
function FormGridRoot({ children, className }: FormGridProps) {
  return (
    <div className={cx("grid grid-cols-1 gap-x-5 gap-y-4 md:grid-cols-2 [&>*]:min-w-0", className)}>
      {children}
    </div>
  );
}

export const FormGrid = Object.assign(FormGridRoot, {
  Full: FormGridFull,
  Actions: FormGridActions,
});
