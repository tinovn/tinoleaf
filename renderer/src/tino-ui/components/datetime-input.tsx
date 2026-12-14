// tino-ui 2.14.0 (273b2ce). Không sửa tay: chạy sync
import { X } from "lucide-react";
import { useRef, type InputHTMLAttributes } from "react";
import { useLabels } from "../context/tino-ui-provider";
import type { FieldVariant } from "./search-box-style";
import { cx, fieldBox, FOCUS_RING } from "./utils";

export type DateTimeInputType = "date" | "datetime-local" | "time";

export type DateTimeInputProps = {
  type?: DateTimeInputType;
  value?: string;
  onChange?: (value: string) => void;
  min?: string;
  max?: string;
  invalid?: boolean;
  /** (2.12.0) "filter": viên bo tròn hết cao 38 px cùng dáng ô chọn trên hàng lọc (`FilterBar`). Mặc định "field" (42 px). */
  variant?: FieldVariant;
} & Omit<InputHTMLAttributes<HTMLInputElement>, "type" | "value" | "onChange" | "min" | "max">;

/** Ô chọn ngày/giờ bản địa kiểu TextInput (hoặc viên 38 px khi `variant="filter"`), trả chuỗi giá trị qua onChange. */
export function DateTimeInput({
  type = "datetime-local",
  value,
  onChange,
  min,
  max,
  invalid,
  variant = "field",
  className,
  ...rest
}: DateTimeInputProps) {
  const filter = variant === "filter";
  const frame = filter ? fieldBox({ invalid }).replace(/\brounded-tile\b/, "rounded-full") : fieldBox({ invalid });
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
        "min-w-0 border-0 text-sm tabular-nums focus:outline-hidden",
        filter
          ? "h-[38px] w-auto px-4 font-medium max-md:min-w-40 max-md:max-w-full max-md:flex-[1_1_auto] max-md:px-3"
          : "h-[42px] w-full px-3.5",
        frame,
        className,
      )}
      {...rest}
    />
  );
}

export interface DateRangeInputProps {
  /** Ngày bắt đầu (`YYYY-MM-DD`, chuỗi rỗng nếu chưa chọn). */
  from: string;
  /** Ngày kết thúc (`YYYY-MM-DD`, chuỗi rỗng nếu chưa chọn). */
  to: string;
  onChange: (range: { from: string; to: string }) => void;
  /** Nhãn nhóm cho trình đọc màn hình (`role="group"`); mặc định `labels.dateRange`. */
  label?: string;
  /** Nhãn ô bắt đầu (`aria-label`); mặc định `labels.dateFrom`. */
  fromLabel?: string;
  /** Nhãn ô kết thúc (`aria-label`); mặc định `labels.dateTo`. */
  toLabel?: string;
  /** Giới hạn nhỏ nhất/lớn nhất (`YYYY-MM-DD`). Hai ô cũng tự chặn ngược ngày theo giá trị ô kia. */
  min?: string;
  max?: string;
  /** "filter" (mặc định): viên bo tròn hết cao 38 px cho hàng lọc. "field": khung 42 px bo tile cho biểu mẫu. */
  variant?: FieldVariant;
  invalid?: boolean;
  disabled?: boolean;
  className?: string;
}

/** (2.12.0) Ô khoảng ngày (từ ngày – đến ngày) trong một khung điều khiển duy nhất, mặc định dáng viên 38 px cho hàng lọc. */
export function DateRangeInput({
  from,
  to,
  onChange,
  label,
  fromLabel,
  toLabel,
  min,
  max,
  variant = "filter",
  invalid,
  disabled,
  className,
}: DateRangeInputProps) {
  const labels = useLabels();
  const fromRef = useRef<HTMLInputElement>(null);
  const filter = variant === "filter";
  const hasValue = from !== "" || to !== "";
  const frame = filter
    ? fieldBox({ within: true, invalid }).replace(/\brounded-tile\b/, "rounded-full")
    : fieldBox({ within: true, invalid });
  const fromMax = to && (!max || to < max) ? to : max;
  const toMin = from && (!min || from > min) ? from : min;

  const inputCls = cx(
    "min-w-0 border-0 bg-transparent text-sm tabular-nums focus:outline-hidden disabled:cursor-not-allowed max-md:flex-1 max-md:text-[13px]",
    filter ? "h-[34px] font-medium" : "h-[38px] flex-1",
  );

  return (
    <div
      role="group"
      aria-label={label ?? labels.dateRange}
      className={cx(
        "inline-flex max-w-full min-w-0 shrink-0 items-center",
        filter
          ? cx("h-[38px] gap-1.5 pl-3.5 max-md:flex max-md:w-full max-md:gap-1 max-md:pl-2.5", hasValue && !disabled ? "pr-1.5 max-md:pr-1" : "pr-3.5 max-md:pr-2.5")
          : cx("h-[42px] w-full gap-2 pl-3.5", hasValue && !disabled ? "pr-1.5" : "pr-3.5"),
        frame,
        className,
      )}
    >
      <input
        ref={fromRef}
        type="date"
        value={from}
        min={min}
        max={fromMax}
        disabled={disabled}
        aria-label={fromLabel ?? labels.dateFrom}
        aria-invalid={invalid || undefined}
        onChange={(e) => onChange({ from: e.target.value, to })}
        className={inputCls}
      />
      <span aria-hidden="true" className="shrink-0 text-ink-3 select-none">
        –
      </span>
      <input
        type="date"
        value={to}
        min={toMin}
        max={max}
        disabled={disabled}
        aria-label={toLabel ?? labels.dateTo}
        aria-invalid={invalid || undefined}
        onChange={(e) => onChange({ from, to: e.target.value })}
        className={inputCls}
      />
      {hasValue && !disabled && (
        <button
          type="button"
          aria-label={labels.clearDateRange}
          onClick={() => {
            onChange({ from: "", to: "" });
            fromRef.current?.focus();
          }}
          className={cx(
            "grid size-7 shrink-0 place-items-center text-ink-3 transition-colors hover:bg-panel-3 hover:text-ink",
            filter ? "rounded-full" : "rounded-lg",
            FOCUS_RING,
          )}
        >
          <X aria-hidden="true" className="size-3.5" strokeWidth={2.2} />
        </button>
      )}
    </div>
  );
}
