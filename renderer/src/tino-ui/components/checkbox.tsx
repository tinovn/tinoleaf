// tino-ui 2.11.3 (424e9ec). Không sửa tay: chạy sync
// Ô đánh dấu dùng <input type="checkbox"> thật (bàn phím, form, trình đọc màn hình chạy sẵn), vẽ lại ô 18 px.
// checked="mixed" bật indeterminate (đọc là "chọn một phần"), dùng cho ô "chọn tất cả" của bảng.
import { Check, Minus } from "lucide-react";
import { useEffect, useId, useRef, type InputHTMLAttributes, type ReactNode } from "react";
import { cx } from "./utils";

export interface CheckboxProps extends Omit<InputHTMLAttributes<HTMLInputElement>, "type" | "checked" | "onChange"> {
  checked: boolean | "mixed";
  onChange: (checked: boolean) => void;
  /** Chữ bên cạnh; không có thì phải truyền aria-label. */
  label?: ReactNode;
  description?: ReactNode;
}

export function Checkbox({ checked, onChange, label, description, className, id, disabled, ...rest }: CheckboxProps) {
  const ref = useRef<HTMLInputElement>(null);
  const autoId = useId();
  const inputId = id ?? autoId;
  const mixed = checked === "mixed";
  useEffect(() => {
    if (ref.current) ref.current.indeterminate = mixed;
  }, [mixed]);
  const box = (
    <span className="relative grid size-[18px] shrink-0 place-items-center">
      <input
        ref={ref}
        id={inputId}
        type="checkbox"
        checked={checked === true}
        disabled={disabled}
        onChange={(e) => onChange(e.target.checked)}
        className="peer absolute inset-0 size-full cursor-pointer appearance-none rounded-[5px] bg-panel ring-[1.5px] ring-line-2 ring-inset checked:bg-brand-fill checked:ring-brand-ink indeterminate:bg-brand-fill indeterminate:ring-brand-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus disabled:cursor-not-allowed disabled:opacity-40"
        {...rest}
      />
      {checked === true && <Check aria-hidden="true" className="pointer-events-none relative size-3.5 text-on-brand" strokeWidth={3} />}
      {mixed && <Minus aria-hidden="true" className="pointer-events-none relative size-3.5 text-on-brand" strokeWidth={3} />}
    </span>
  );
  if (!label) return <span className={cx("inline-flex", className)}>{box}</span>;
  return (
    <label htmlFor={inputId} className={cx("inline-flex cursor-pointer items-start gap-2.5", disabled && "cursor-not-allowed opacity-60", className)}>
      <span className="mt-px">{box}</span>
      <span className="min-w-0">
        <span className="block text-sm font-medium text-ink">{label}</span>
        {description && <span className="mt-0.5 block text-[13px] text-ink-3">{description}</span>}
      </span>
    </label>
  );
}
