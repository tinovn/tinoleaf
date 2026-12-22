// tino-ui 2.22.0 (44093aa). Không sửa tay: chạy sync
import { Search, X } from "lucide-react";
import {
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
  type ButtonHTMLAttributes,
  type InputHTMLAttributes,
  type KeyboardEvent,
  type Ref,
} from "react";
import { useLabels } from "../context/tino-ui-provider";
import { Kbd } from "./kbd";
import { useScrollEdges, type FadeSurface } from "./page-tabs-scroll";
import { SEARCH_BOX_HEIGHT, searchBoxFrame, type FieldVariant, type SearchBoxSize } from "./search-box-style";
import { cx, FOCUS_RING } from "./utils";

export type { FieldVariant, SearchBoxSize };

export type SwitchProps = {
  checked: boolean;
  onChange: (v: boolean) => void;
  /** Nhãn đọc màn hình khi không gắn với `<label htmlFor={id}>`. */
  label?: string;
  /** (2.12.0) Trạng thái lỗi (đặt `aria-invalid="true"` và viền báo lỗi `ring-bad-dot`). */
  invalid?: boolean;
  ref?: Ref<HTMLButtonElement>;
} & Omit<ButtonHTMLAttributes<HTMLButtonElement>, "onChange" | "children" | "role" | "type">;

/** Công tắc bật/tắt (`role="switch"`), Space/Enter đảo trạng thái; nhận `...rest` của `<button>` (`id`, `aria-describedby`, `aria-invalid`). */
export function Switch({
  checked,
  onChange,
  label,
  invalid,
  disabled,
  className,
  onClick,
  "aria-label": ariaLabel,
  "aria-invalid": ariaInvalid,
  ref,
  ...rest
}: SwitchProps) {
  const resolvedInvalid = ariaInvalid ?? (invalid ? true : undefined);
  const isInvalid =
    Boolean(invalid) || (ariaInvalid !== undefined && ariaInvalid !== false && ariaInvalid !== "false");

  return (
    <button
      {...rest}
      ref={ref}
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={ariaLabel ?? label}
      aria-invalid={resolvedInvalid}
      disabled={disabled}
      onClick={(e) => {
        onClick?.(e);
        if (!e.defaultPrevented) onChange(!checked);
      }}
      className={cx(
        "relative h-[26px] w-11 shrink-0 rounded-full transition-colors duration-200 disabled:opacity-40",
        FOCUS_RING,
        // Bật: nền brand giữ nhận diện, viền trong brand-ink để phần báo trạng thái đạt ≥ 3:1 (brand trên panel sáng 2,36:1).
        isInvalid
          ? checked
            ? "bg-brand ring-[1.5px] ring-bad-dot ring-inset"
            : "bg-line-2 ring-[1.5px] ring-bad-dot ring-inset"
          : checked
            ? "bg-brand ring-[1.5px] ring-brand-ink ring-inset"
            : "bg-line-2",
        className,
      )}
    >
      <i
        aria-hidden="true"
        className={cx(
          "absolute top-[3px] left-[3px] size-5 rounded-full bg-white shadow-sm transition-transform duration-200",
          checked && "translate-x-[18px]",
        )}
      />
    </button>
  );
}

export interface SegmentedProps<V extends string = string> {
  value: V;
  options: Array<[V, string]>;
  onChange: (v: V) => void;
  label: string;
  className?: string;
}

/** Nút chọn dạng tablist, hỗ trợ mũi tên trái/phải vòng và Home/End. */
export function Segmented<V extends string>({ value, options, onChange, label, className }: SegmentedProps<V>) {
  const refs = useRef<Array<HTMLButtonElement | null>>([]);
  const activeIdx = options.findIndex(([v]) => v === value);
  const focusIdx = activeIdx >= 0 ? activeIdx : 0;

  const onKeyDown = (e: KeyboardEvent<HTMLButtonElement>, idx: number) => {
    const len = options.length;
    if (len === 0) return;
    let next = -1;
    if (e.key === "ArrowRight") next = (idx + 1) % len;
    else if (e.key === "ArrowLeft") next = (idx - 1 + len) % len;
    else if (e.key === "Home") next = 0;
    else if (e.key === "End") next = len - 1;
    if (next < 0) return;
    const item = options[next];
    if (!item) return;
    e.preventDefault();
    onChange(item[0]);
    refs.current[next]?.focus();
  };

  return (
    <div role="tablist" aria-label={label} className={cx("inline-flex h-9 items-center rounded-tile bg-panel-3 p-0.5", className)}>
      {options.map(([v, text], i) => {
        const selected = v === value;
        return (
          <button
            key={v}
            ref={(el) => {
              refs.current[i] = el;
            }}
            type="button"
            role="tab"
            aria-selected={selected}
            tabIndex={i === focusIdx ? 0 : -1}
            onClick={() => onChange(v)}
            onKeyDown={(e) => onKeyDown(e, i)}
            className={cx(
              "h-8 rounded-lg px-3 text-[13px] whitespace-nowrap transition-colors",
              FOCUS_RING,
              // Mục đang chọn theo thiết kế v2 (2.14.0): nền panel chữ ink nổi bằng shadow-ctl trên rãnh panel-3; cao tổng 36 px.
              selected ? "bg-panel font-semibold text-ink shadow-ctl" : "font-medium text-ink-3 hover:text-ink",
            )}
          >
            {text}
          </button>
        );
      })}
    </div>
  );
}

/** Vòng focus nằm trong hộp 34 px của viên lọc để vùng cuộn ngang không cắt mép trên/dưới. */
const CHIP_FOCUS_RING = "focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-focus";

export interface FilterChipsProps<V extends string = string> {
  value: V;
  /** [giá trị, nhãn, số đếm?]; bỏ phần tử thứ 3 hoặc truyền `null`/`undefined` để bỏ số đếm của từng viên
   *  (ví dụ danh sách tải nối theo con trỏ không có tổng). */
  options: Array<[V, string, (number | null)?]>;
  onChange: (v: V) => void;
  label?: string;
  /** (2.10.0) Nền dưới hàng viên lọc cho mép mờ khi tràn ngang (`canvas` mặc định, `panel` khi nằm trong thẻ). */
  surface?: FadeSurface;
  className?: string;
}

/** Viên lọc cao 34 px (2.11.0, như `.kh-chip` của Tino; 2.14.0 số đếm thành chữ thường cạnh nhãn như thiết kế v2) có
 *  số đếm tuỳ chọn theo từng viên; đang chọn nền selected chữ trắng, tràn ngang có mép mờ hai bên. */
export function FilterChips<V extends string>({
  value,
  options,
  onChange,
  label,
  surface = "canvas",
  className,
}: FilterChipsProps<V>) {
  const labels = useLabels();
  const rowRef = useRef<HTMLDivElement>(null);
  const { edges } = useScrollEdges(rowRef, options.length);
  const fadeBg = surface === "panel" ? "from-panel" : "from-canvas";

  return (
    <div className={cx("relative min-w-0 max-w-full", className)}>
      <div
        ref={rowRef}
        role="group"
        aria-label={label ?? labels.filter}
        className="flex flex-nowrap items-center gap-1.5 overflow-x-auto [scrollbar-width:none]"
      >
        {options.map(([v, text, n]) => {
          const selected = v === value;
          return (
            <button
              key={v}
              type="button"
              aria-pressed={selected}
              onClick={() => onChange(v)}
              className={cx(
                "inline-flex h-[34px] shrink-0 items-center gap-1.5 rounded-full px-3.5 text-[13px] font-medium whitespace-nowrap transition-colors",
                CHIP_FOCUS_RING,
                selected
                  ? "bg-selected text-on-selected"
                  : "bg-panel text-ink-2 ring-1 ring-line ring-inset hover:text-ink hover:ring-line-2",
              )}
            >
              {text}
              {n != null && (
                // Số đếm dạng chữ thường cạnh nhãn (thiết kế v2): bỏ viên nền 20 px để tránh viên lồng trong viên.
                <span
                  className={cx(
                    "tabular-nums",
                    selected ? "font-normal text-on-selected" : "font-medium text-ink-3",
                  )}
                >
                  {n}
                </span>
              )}
            </button>
          );
        })}
      </div>
      <span
        aria-hidden="true"
        data-scroll-fade="left"
        className={cx(
          "pointer-events-none absolute inset-y-0 left-0 w-7 bg-linear-to-r to-transparent transition-opacity duration-150 motion-reduce:transition-none",
          fadeBg,
          edges.left ? "opacity-100" : "opacity-0",
        )}
      />
      <span
        aria-hidden="true"
        data-scroll-fade="right"
        className={cx(
          "pointer-events-none absolute inset-y-0 right-0 w-7 bg-linear-to-l to-transparent transition-opacity duration-150 motion-reduce:transition-none",
          fadeBg,
          edges.right ? "opacity-100" : "opacity-0",
        )}
      />
    </div>
  );
}

export interface SearchBoxProps {
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  className?: string;
  /** (2.3.0) Mili giây chờ gõ trước khi gọi onChange (VD 300, tránh gọi API theo từng phím); Enter gọi ngay.
   *  Ô giữ chữ đang gõ cục bộ; `value` đổi từ ngoài (Back, xoá lọc) thì thay chữ. Mặc định 0: gọi ngay mỗi phím. */
  delay?: number;
  /** (2.8.0) Gợi ý phím tắt hiển thị bên phải khi ô trống (VD "/" hoặc "⌘K"). Chỉ hiển thị; app tự gắn phím tắt. */
  shortcut?: string;
  /** (2.10.0) Cỡ ô tìm: "sm" (36 px, mặc định cho thanh trên và hàng lọc) hoặc "md" (42 px, cho hộp thoại tìm nhanh). */
  size?: SearchBoxSize;
  /** (2.11.0) "filter": ô tìm của hàng lọc trang danh sách, viên bo tròn hết cao 38 px như khu khách Tino (bỏ qua `size`).
   *  Mặc định "field": như cũ. */
  variant?: FieldVariant;
  /** (2.15.0) Tham chiếu trực tiếp tới `<input>` bên trong (VD tự focus khi mở khung thả xuống). */
  inputRef?: Ref<HTMLInputElement | null>;
  /** (2.15.0) Thuộc tính bổ sung chuyển xuống `<input>` (VD `role="combobox"`, `aria-activedescendant`, `onKeyDown`). */
  inputProps?: Omit<InputHTMLAttributes<HTMLInputElement>, "value" | "onChange" | "placeholder" | "type">;
}

/** Ô tìm kiếm dùng chung (sm 36 px / md 42 px, bo 10, nền panel, viền nghỉ line-2), có nút xoá nhanh và phím tắt tuỳ chọn. */
export function SearchBox({
  value,
  onChange,
  placeholder,
  className,
  delay = 0,
  shortcut,
  size = "sm",
  variant = "field",
  inputRef: externalInputRef,
  inputProps,
}: SearchBoxProps) {
  const labels = useLabels();
  const hint = placeholder ?? labels.search;
  const inputRef = useRef<HTMLInputElement>(null);
  useImperativeHandle<HTMLInputElement | null, HTMLInputElement | null>(externalInputRef, () => inputRef.current, []);
  const [text, setText] = useState(value);
  const [seen, setSeen] = useState(value);
  // Chữ đã gửi mà app chưa trả về qua `value`: không gửi lại (Enter rồi hết giờ chờ).
  const [sent, setSent] = useState<string | null>(null);
  if (value !== seen) {
    setSeen(value);
    setText(value);
    setSent(null);
  }
  const push = useRef(onChange);
  useEffect(() => {
    push.current = onChange;
  }, [onChange]);
  useEffect(() => {
    if (delay <= 0 || text === seen || text === sent) return;
    const timer = window.setTimeout(() => {
      setSent(text);
      push.current(text);
    }, delay);
    return () => window.clearTimeout(timer);
  }, [text, seen, sent, delay]);

  const shown = delay > 0 ? text : value;
  const hasText = shown.length > 0;

  const clear = () => {
    if (delay > 0) {
      setText("");
      setSent("");
    }
    onChange("");
    inputRef.current?.focus();
  };

  const filter = variant === "filter";
  const isMd = size === "md" && !filter;

  return (
    <span
      className={cx(
        "flex min-w-0 items-center gap-2",
        filter ? "h-[38px]" : SEARCH_BOX_HEIGHT[size],
        isMd || filter ? "pl-3.5" : "pl-3",
        filter
          ? hasText ? "pr-1.5" : shortcut ? "pr-2.5" : "pr-4"
          : isMd ? (hasText ? "pr-1.5" : shortcut ? "pr-2.5" : "pr-3.5") : hasText ? "pr-1" : shortcut ? "pr-2" : "pr-3",
        searchBoxFrame({ within: true, pill: filter }),
        className,
      )}
    >
      <Search aria-hidden="true" className={cx("shrink-0 text-ink-3", isMd ? "size-[18px]" : "size-4")} strokeWidth={2} />
      <input
        {...inputProps}
        ref={inputRef}
        type="search"
        value={shown}
        onChange={(e) => (delay > 0 ? setText(e.target.value) : onChange(e.target.value))}
        onKeyDown={(e) => {
          if (delay > 0 && e.key === "Enter" && text !== seen && text !== sent) {
            setSent(text);
            push.current(text);
          }
          inputProps?.onKeyDown?.(e);
        }}
        placeholder={hint}
        aria-label={inputProps?.["aria-label"] ?? hint}
        className={cx(
          "min-w-0 flex-1 border-0 bg-transparent placeholder:text-ink-3 focus:outline-hidden [&::-webkit-search-cancel-button]:appearance-none",
          isMd ? "h-10 text-sm" : filter ? "h-[34px] text-sm" : "h-8 text-[13.5px]",
          inputProps?.className,
        )}
      />
      {hasText && (
        <button
          type="button"
          aria-label={labels.clearSearch}
          onClick={clear}
          className={cx(
            "grid shrink-0 place-items-center text-ink-3 transition-colors hover:bg-panel-3 hover:text-ink",
            filter ? "rounded-full" : "rounded-lg",
            isMd || filter ? "size-8" : "size-7",
            FOCUS_RING,
          )}
        >
          <X aria-hidden="true" className="size-4" strokeWidth={2} />
        </button>
      )}
      {!hasText && shortcut && (
        <Kbd aria-hidden="true" className="shrink-0">
          {shortcut}
        </Kbd>
      )}
    </span>
  );
}
