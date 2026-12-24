// tino-ui 2.24.1 (52c5a77). Không sửa tay: chạy sync
import { Check, ChevronDown, Copy } from "lucide-react";
import {
  useEffect,
  useId,
  useRef,
  useState,
  type InputHTMLAttributes,
  type ReactNode,
  type SelectHTMLAttributes,
} from "react";
import { useLabels } from "../context/tino-ui-provider";
import type { FieldVariant } from "./search-box-style";
import { cx, fieldBox, FOCUS_RING } from "./utils";

export interface FieldRowIds {
  /** id đặt lên điều khiển (khớp `htmlFor` của `<label>`). */
  id: string;
  /** id của đoạn gợi ý (chỉ có giá trị khi truyền `hint`). */
  hintId?: string;
  /** id của đoạn lỗi (chỉ có giá trị khi truyền `error`). */
  errorId?: string;
  /** Chuỗi ghép sẵn cho `aria-describedby` từ `hintId` và `errorId` đang hiện. */
  describedBy?: string;
}

export type FieldRowProps = {
  label: string;
  hint?: string;
  /** (2.8.0) Chữ lỗi dưới điều khiển, màu bad. */
  error?: ReactNode;
  /** (2.12.0) Gắn nhãn là `<label htmlFor={...}>` trỏ tới `id` của điều khiển. */
  htmlFor?: string;
  /** (2.12.0) Bí danh của `htmlFor` (ưu tiên `htmlFor` khi truyền cả hai). */
  id?: string;
  /** (2.12.0) Đặt `id` lên đoạn gợi ý để điều khiển nối `aria-describedby`. */
  hintId?: string;
  /** (2.12.0) Đặt `id` lên đoạn lỗi để điều khiển nối `aria-describedby`. */
  errorId?: string;
  /** Điều khiển của hàng, hoặc hàm nhận `{ id, hintId, errorId, describedBy }` do `FieldRow` cấp. */
  children: ReactNode | ((ids: FieldRowIds) => ReactNode);
  block?: boolean;
  className?: string;
};

/** Hàng form: nhãn + gợi ý bên trái, điều khiển bên phải từ 768 px; dưới 768 px một cột, điều khiển rộng hết hàng.
 *  Tách nhau bằng border-t. Truyền `htmlFor`/`id` hoặc hàm con để nhãn thành `<label>` và gợi ý/lỗi có `id` nối `aria-describedby`. */
export function FieldRow({
  label,
  hint,
  error,
  htmlFor,
  id,
  hintId,
  errorId,
  children,
  block,
  className,
}: FieldRowProps) {
  const autoId = useId();
  const isRenderProp = typeof children === "function";
  const explicitFor = htmlFor ?? id;
  const controlId = explicitFor ?? (isRenderProp ? autoId : undefined);
  const resolvedHintId = hint ? (hintId ?? (controlId ? `${controlId}-hint` : undefined)) : undefined;
  const resolvedErrorId = error ? (errorId ?? (controlId ? `${controlId}-error` : undefined)) : undefined;
  const describedBy = [resolvedHintId, resolvedErrorId].filter(Boolean).join(" ") || undefined;

  const content = isRenderProp
    ? children({
        id: controlId ?? autoId,
        hintId: resolvedHintId,
        errorId: resolvedErrorId,
        describedBy,
      })
    : children;

  return (
    <div className={cx("@container flex flex-wrap items-center gap-x-5 gap-y-2.5 border-t border-line py-3.5 first:border-t-0", className)}>
      <div className="min-w-0 flex-[1_1_220px]">
        {controlId ? (
          <label htmlFor={controlId} className="block text-sm font-semibold">
            {label}
          </label>
        ) : (
          <p className="text-sm font-semibold">{label}</p>
        )}
        {hint && (
          <p id={resolvedHintId} className="mt-0.5 text-[13px] leading-normal text-ink-3">
            {hint}
          </p>
        )}
      </div>
      <div
        className={
          block
            ? "flex basis-full flex-col"
            : "flex min-w-0 basis-full flex-col items-start @[520px]:flex-[0_1_280px] @[520px]:items-end md:has-[[role=switch]]:basis-auto md:has-[[role=switch]]:flex-[0_1_auto] md:has-[[role=switch]]:max-w-[280px] md:has-[[role=switch]]:items-end"
        }
      >
        {content}
        {error && (
          <p id={resolvedErrorId} className="mt-1.5 text-[13px] leading-normal text-bad">
            {error}
          </p>
        )}
      </div>
    </div>
  );
}

export type TextInputProps = { unit?: string; mono?: boolean; invalid?: boolean } & InputHTMLAttributes<HTMLInputElement>;

/** Ô nhập cao 42 bo tile, rộng 100% cột, hỗ trợ đơn vị, chữ mono và trạng thái lỗi. Kiểu chung `fieldBox` (2.8.0). */
export function TextInput({ unit, mono, invalid, className, ...rest }: TextInputProps) {
  return (
    <label className={cx("flex h-[42px] w-full min-w-0 items-center gap-2 px-3.5", fieldBox({ within: true, invalid }), className)}>
      <input
        className={cx(
          "h-[38px] min-w-0 flex-1 border-0 bg-transparent text-sm placeholder:text-ink-3 focus:outline-hidden disabled:cursor-not-allowed",
          mono && "font-mono",
          unit && "text-right",
        )}
        aria-invalid={invalid || undefined}
        {...rest}
      />
      {unit && <span className="shrink-0 text-[13px] text-ink-3">{unit}</span>}
    </label>
  );
}

export interface SelectOption {
  value: string;
  label: string;
  disabled?: boolean;
}

export type SelectInputSize = "sm" | "md";

export type SelectInputProps = {
  options: Array<string | SelectOption>;
  /** (2.10.0) Cỡ điều khiển: `md` cao 42 px (biểu mẫu, mặc định), `sm` cao 36 px (hàng lọc). */
  size?: SelectInputSize;
  /** (2.11.0) "filter": ô chọn của hàng lọc trang danh sách, viên bo tròn hết cao 38 px, chữ 14 px đậm vừa như khu
   *  khách Tino (bỏ qua `size`). Mặc định "field": như cũ. */
  variant?: FieldVariant;
} & Omit<SelectHTMLAttributes<HTMLSelectElement>, "size">;

/** Ô chọn thả xuống bo tile: cao 42 px (`md`, mặc định) hoặc 36 px (`sm`, hàng lọc); `variant="filter"` viên 38 px. */
export function SelectInput({ options, size = "md", variant = "field", className, ...rest }: SelectInputProps) {
  const filter = variant === "filter";
  const small = size === "sm";
  return (
    <span className={cx("relative flex w-full min-w-0 items-center", className)}>
      <select
        className={cx(
          "w-full cursor-pointer appearance-none border-0 focus:outline-hidden",
          filter
            ? "h-[38px] pr-10 pl-4 text-sm font-medium max-md:pr-8 max-md:pl-3"
            : small
              ? "h-9 pr-9 pl-3 text-[13.5px]"
              : "h-[42px] pr-10 pl-3.5 text-sm",
          filter ? fieldBox().replace(/\brounded-tile\b/, "rounded-full") : fieldBox(),
        )}
        {...rest}
      >
        {options.map((o) => {
          const item = typeof o === "string" ? { value: o, label: o } : o;
          return (
            <option key={item.value} value={item.value} disabled={item.disabled}>
              {item.label}
            </option>
          );
        })}
      </select>
      <ChevronDown
        aria-hidden="true"
        className={cx(
          "pointer-events-none absolute size-4 text-ink-2",
          filter ? "right-4 max-md:right-2.5" : small ? "right-3" : "right-3.5",
        )}
        strokeWidth={2}
      />
    </span>
  );
}

export type RadioCardsProps = { value: number; options: Array<[string, string?]>; onChange: (i: number) => void; label: string; className?: string };

/** Lựa chọn dạng thẻ (chế độ bảo vệ, môi trường…). */
export function RadioCards({ value, options, onChange, label, className }: RadioCardsProps) {
  return (
    <div role="radiogroup" aria-label={label} className={cx("grid grid-cols-[repeat(auto-fit,minmax(170px,1fr))] gap-2.5", className)}>
      {options.map(([title, desc], i) => (
        <button
          key={title}
          type="button"
          role="radio"
          aria-checked={i === value}
          onClick={() => onChange(i)}
          className={cx(
            "flex flex-col gap-[3px] rounded-xl px-3.5 py-3 text-left ring-inset transition-shadow",
            FOCUS_RING,
            i === value ? "bg-brand-50 ring-[1.5px] ring-brand-ink" : "bg-panel ring-1 ring-line-strong hover:ring-ink-3",
          )}
        >
          <b className="flex items-center gap-2 text-sm font-semibold">
            <i
              aria-hidden="true"
              className={cx(
                "size-4 shrink-0 rounded-full ring-inset",
                i === value ? "ring-[5px] ring-brand-ink" : "ring-[1.5px] ring-line-strong",
              )}
            />
            {title}
          </b>
          {desc && <small className="pl-6 text-[12.5px] leading-[1.45] text-ink-3">{desc}</small>}
        </button>
      ))}
    </div>
  );
}

export type ChipSelectProps = { value: string[]; options: string[]; onChange: (v: string[]) => void; label: string; className?: string };

/** Chọn nhiều mục dạng chip. */
export function ChipSelect({ value, options, onChange, label, className }: ChipSelectProps) {
  return (
    <div role="group" aria-label={label} className={cx("flex flex-wrap gap-1.5", className)}>
      {options.map((o) => {
        const on = value.includes(o);
        return (
          <button
            key={o}
            type="button"
            aria-pressed={on}
            onClick={() => onChange(on ? value.filter((x) => x !== o) : [...value, o])}
            className={cx(
              "h-8 rounded-full px-3 text-[13px] whitespace-nowrap transition-colors",
              FOCUS_RING,
              on
                ? "bg-selected font-semibold text-on-selected"
                : "bg-panel font-medium text-ink-2 ring-1 ring-line ring-inset hover:bg-panel-2 hover:text-ink",
            )}
          >
            {o}
          </button>
        );
      })}
    </div>
  );
}

export type CopyFieldProps = { value: string; className?: string };

/** Ô chỉ đọc chữ mono kèm nút sao chép. */
export function CopyField({ value, className }: CopyFieldProps) {
  const labels = useLabels();
  const [done, setDone] = useState(false);
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);

  const onCopy = () => {
    void navigator.clipboard?.writeText(value);
    setDone(true);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setDone(false), 1400);
  };

  return (
    <span className={cx("flex h-[42px] w-full min-w-0 items-center gap-2 rounded-tile bg-panel-2 pr-1.5 pl-3.5 ring-1 ring-line ring-inset", className)}>
      <code className="min-w-0 flex-1 truncate font-mono text-[12.5px]">{value}</code>
      <button
        type="button"
        aria-label={done ? labels.copied : labels.copy}
        onClick={onCopy}
        className={cx("grid size-8 place-items-center rounded-[9px] text-ink-3 hover:bg-panel-3 hover:text-ink", FOCUS_RING)}
      >
        {done ? <Check aria-hidden="true" className="size-4" strokeWidth={2} /> : <Copy aria-hidden="true" className="size-4" strokeWidth={2} />}
      </button>
    </span>
  );
}

export type SaveBarVariant = "footer" | "floating";

export type SaveBarProps = {
  note?: ReactNode;
  children: ReactNode;
  /** (2.23.0) `"footer"` dính chân thẻ (mặc định), `"floating"` thanh nổi `position: sticky` cách đáy 16 px. */
  variant?: SaveBarVariant;
  className?: string;
};

/** Thanh lưu ở chân thẻ form (`footer`, mặc định) hoặc thanh nổi dính đáy vùng nhìn (`floating`). */
export function SaveBar({ note, children, variant = "footer", className }: SaveBarProps) {
  if (variant === "floating") {
    return (
      <footer
        data-save-bar="floating"
        className={cx(
          "sticky bottom-[calc(16px+env(safe-area-inset-bottom,0px))] z-20 flex flex-wrap items-center justify-between gap-x-3 gap-y-2.5 rounded-card bg-panel px-5 py-3 shadow-pop max-sm:px-4 motion-safe:animate-[tino-savebar-in_180ms_var(--ease-tino)_both] motion-reduce:animate-none",
          className,
        )}
      >
        {note && (
          <span
            role="status"
            title={typeof note === "string" ? note : undefined}
            className="min-w-0 flex-[1_1_180px] truncate text-[13px] text-ink-3 max-sm:basis-full"
          >
            {note}
          </span>
        )}
        <div
          className={cx(
            "flex max-w-full flex-wrap items-center justify-end gap-2.5 max-sm:w-full",
            !note && "ml-auto",
          )}
        >
          {children}
        </div>
      </footer>
    );
  }

  return (
    <footer className={cx("flex flex-wrap items-center justify-end gap-2.5 rounded-b-card border-t border-line bg-panel-2 px-5 py-3", className)}>
      {note && <span role="status" className="mr-auto text-[13px] text-ink-3">{note}</span>}
      {children}
    </footer>
  );
}
