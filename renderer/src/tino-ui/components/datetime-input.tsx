// tino-ui 2.11.3 (424e9ec). Không sửa tay: chạy sync
import type { InputHTMLAttributes } from "react";
import { cx, fieldBox } from "./utils";

export type DateTimeInputType = "date" | "datetime-local" | "time";

export type DateTimeInputProps = {
  type?: DateTimeInputType;
  value?: string;
  onChange?: (value: string) => void;
  min?: string;
  max?: string;
  invalid?: boolean;
} & Omit<InputHTMLAttributes<HTMLInputElement>, "type" | "value" | "onChange" | "min" | "max">;

/** Ô chọn ngày/giờ bản địa kiểu TextInput, trả chuỗi giá trị qua onChange. */
export function DateTimeInput({
  type = "datetime-local",
  value,
  onChange,
  min,
  max,
  invalid,
  className,
  ...rest
}: DateTimeInputProps) {
  return (
    <input
      type={type}
      value={value}
      min={min}
      max={max}
      onChange={onChange ? (e) => onChange(e.target.value) : undefined}
      aria-invalid={invalid || undefined}
      className={cx(
        // Ô nhập: chỉ báo focus là vòng focus:ring; ở chế độ màu cưỡng bức (bỏ box-shadow) là viền trong suốt của
        // focus:outline-hidden được hệ thống tô màu. Không ghép FOCUS_RING: outline-2 của nó đọc --tw-outline-style = none.
        "h-[42px] w-full min-w-0 border-0 px-3.5 text-sm tabular-nums focus:outline-hidden",
        fieldBox({ invalid }),
        className,
      )}
      {...rest}
    />
  );
}
