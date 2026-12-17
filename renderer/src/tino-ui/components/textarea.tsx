// tino-ui 2.18.0 (f6ac44f). Không sửa tay: chạy sync
import { useState, type ChangeEvent, type TextareaHTMLAttributes } from "react";
import { cx, fieldBox } from "./utils";

export type TextareaProps = {
  mono?: boolean;
  invalid?: boolean;
  showCount?: boolean;
} & TextareaHTMLAttributes<HTMLTextAreaElement>;

/** Ô nhập nhiều dòng bo tile, giống TextInput, hỗ trợ đếm ký tự khi có maxLength. */
export function Textarea({
  mono,
  invalid,
  showCount,
  rows = 4,
  maxLength,
  value,
  defaultValue,
  onChange,
  className,
  ...rest
}: TextareaProps) {
  const [innerLen, setInnerLen] = useState(() => (defaultValue != null ? String(defaultValue).length : 0));
  const count = value !== undefined ? String(value).length : innerLen;
  const hasCounter = Boolean(showCount && maxLength != null);

  const handleChange = (e: ChangeEvent<HTMLTextAreaElement>) => {
    if (value === undefined) setInnerLen(e.target.value.length);
    onChange?.(e);
  };

  const field = (
    <textarea
      rows={rows}
      maxLength={maxLength}
      value={value}
      defaultValue={defaultValue}
      onChange={handleChange}
      aria-invalid={invalid || undefined}
      className={cx(
        // Ô nhập: chỉ báo focus là vòng focus:ring; ở chế độ màu cưỡng bức (bỏ box-shadow) là viền trong suốt của
        // focus:outline-hidden được hệ thống tô màu. Không ghép FOCUS_RING: outline-2 của nó đọc --tw-outline-style = none.
        "block w-full min-w-0 resize-y border-0 px-3.5 py-2.5 text-sm focus:outline-hidden",
        fieldBox({ invalid }),
        mono && "font-mono",
        !hasCounter && className,
      )}
      {...rest}
    />
  );

  if (!hasCounter) return field;

  return (
    <div className={cx("w-full min-w-0", className)}>
      {field}
      <p className="mt-1 text-right text-xs text-ink-3 tabular-nums">
        {count} / {maxLength}
      </p>
    </div>
  );
}
