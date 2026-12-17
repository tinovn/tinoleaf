// tino-ui 2.19.0 (f729de5). Không sửa tay: chạy sync
// Ô chọn có tìm (chọn quan hệ: khách hàng, dự án, website…). role="combobox" + listbox, aria-activedescendant.
// Chế độ tại chỗ (mặc định): gõ để lọc không phân biệt hoa thường, bỏ dấu. Chế độ máy chủ (`onQueryChange`): gửi từ
// khoá sau `delay` ms (mặc định 300) và hiện nguyên `options` máy chủ trả về; `loading` hiện trạng thái đang tải.
// Mũi tên lên/xuống chọn mục sáng; Enter chọn; Esc đóng (Esc lần nữa xoá chữ đang gõ). Danh sách vẽ qua portal.
import { ChevronDown, Loader2 } from "lucide-react";
import { useEffect, useId, useRef, useState, type FocusEventHandler, type KeyboardEvent } from "react";
import { createPortal } from "react-dom";
import { useLabels } from "../context/tino-ui-provider";
import { fold } from "./data-table-state";
import { useFloating } from "./floating";
import type { FieldVariant } from "./search-box-style";
import { cx, fieldBox } from "./utils";

export interface ComboboxOption {
  value: string;
  label: string;
  note?: string;
}

export interface ComboboxProps {
  /** Nhãn cho trình đọc màn hình (hoặc dùng id + <label htmlFor>). */
  label?: string;
  id?: string;
  value: string | null;
  onChange: (value: string) => void;
  options: ComboboxOption[];
  placeholder?: string;
  invalid?: boolean;
  disabled?: boolean;
  /** (2.12.0) Chế độ tìm phía máy chủ: gọi khi chữ gõ đổi (chờ `delay` ms). Khi truyền prop này, danh sách `options`
   *  không bị lọc lại tại chỗ. */
  onQueryChange?: (query: string) => void;
  /** (2.12.0) Mili giây chờ gõ trước khi gọi `onQueryChange`; mặc định 300 (0 = gọi ngay mỗi phím). */
  delay?: number;
  /** (2.12.0) Đang tải danh sách từ máy chủ: hiện biểu tượng xoay và dòng đang tải, đặt `aria-busy` trên listbox. */
  loading?: boolean;
  /** (2.12.0) Gọi khi ô nhập mất focus. */
  onBlur?: FocusEventHandler<HTMLInputElement>;
  /** (2.12.0) Nối tới phần tử gợi ý hoặc lỗi cho trình đọc màn hình. */
  "aria-describedby"?: string;
  /** (2.12.0) "filter": viên bo tròn hết cao 38 px cho hàng lọc (`FilterBar.searchSlot`). Mặc định "field" (42 px). */
  variant?: FieldVariant;
  className?: string;
}

export function Combobox({
  label,
  id,
  value,
  onChange,
  options,
  placeholder,
  invalid,
  disabled,
  onQueryChange,
  delay = 300,
  loading = false,
  onBlur,
  "aria-describedby": ariaDescribedBy,
  variant = "field",
  className,
}: ComboboxProps) {
  const labels = useLabels();
  const autoId = useId();
  const inputId = id ?? autoId;
  const listId = `${inputId}-list`;
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState<string | null>(null);
  const [active, setActive] = useState(0);
  const [picked, setPicked] = useState<ComboboxOption | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const list = useFloating(open, box, "bottom-start", true);
  const timer = useRef<number | undefined>(undefined);
  const pushQuery = useRef(onQueryChange);

  useEffect(() => {
    pushQuery.current = onQueryChange;
  }, [onQueryChange]);

  useEffect(() => () => window.clearTimeout(timer.current), []);

  const clearTimer = () => {
    window.clearTimeout(timer.current);
    timer.current = undefined;
  };

  const remote = onQueryChange !== undefined;
  const current = options.find((o) => o.value === value) ?? (picked?.value === value ? picked : undefined);
  const q = fold((query ?? "").trim());
  const shown = remote ? options : q ? options.filter((o) => fold(`${o.label} ${o.note ?? ""}`).includes(q)) : options;
  const at = Math.min(active, Math.max(0, shown.length - 1));

  const pick = (o: ComboboxOption | undefined) => {
    if (!o) return;
    clearTimer();
    setPicked(o);
    onChange(o.value);
    setQuery(null);
    setOpen(false);
  };
  const onKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      if (!open) return setOpen(true);
      const step = e.key === "ArrowDown" ? 1 : -1;
      setActive((at + step + shown.length) % Math.max(1, shown.length));
    } else if (e.key === "Enter" && open) {
      e.preventDefault();
      pick(shown[at]);
    } else if (e.key === "Escape") {
      if (open || query !== null) e.stopPropagation();
      if (open) setOpen(false);
      else {
        clearTimer();
        setQuery(null);
      }
    }
  };

  const filter = variant === "filter";
  const frame = filter
    ? fieldBox({ within: true, invalid }).replace(/\brounded-tile\b/, "rounded-full")
    : fieldBox({ within: true, invalid });

  return (
    <div
      ref={box}
      className={cx("relative flex w-full min-w-0 items-center", filter ? "h-[38px]" : "h-[42px]", frame, className)}
    >
      <input
        id={inputId}
        role="combobox"
        aria-label={label}
        aria-expanded={open}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={open && shown[at] ? `${listId}-${at}` : undefined}
        aria-describedby={ariaDescribedBy}
        aria-invalid={invalid || undefined}
        disabled={disabled}
        autoComplete="off"
        value={query ?? current?.label ?? ""}
        placeholder={placeholder}
        onChange={(e) => {
          const next = e.target.value;
          setQuery(next);
          setActive(0);
          setOpen(true);
          if (remote) {
            clearTimer();
            if (delay <= 0) {
              pushQuery.current?.(next);
            } else {
              timer.current = window.setTimeout(() => {
                timer.current = undefined;
                pushQuery.current?.(next);
              }, delay);
            }
          }
        }}
        onFocus={() => setOpen(true)}
        onBlur={(e) => {
          clearTimer();
          setOpen(false);
          setQuery(null);
          onBlur?.(e);
        }}
        onKeyDown={onKey}
        className={cx(
          "min-w-0 flex-1 border-0 bg-transparent text-sm placeholder:text-ink-3 focus:outline-hidden disabled:cursor-not-allowed",
          filter ? "h-[34px] pl-4 font-medium max-md:pl-3" : "h-[38px] pl-3.5",
        )}
      />
      {loading ? (
        <Loader2
          aria-hidden="true"
          className={cx(
            "size-4 shrink-0 animate-spin text-ink-3 motion-reduce:animate-none",
            filter ? "mr-3.5 max-md:mr-2.5" : "mr-3.5",
          )}
          strokeWidth={2}
        />
      ) : (
        <ChevronDown
          aria-hidden="true"
          className={cx(
            "size-4 shrink-0",
            filter ? "mr-3.5 max-md:mr-2.5" : "mr-3.5",
            disabled ? "text-ink-3" : "text-ink-2",
          )}
          strokeWidth={2}
        />
      )}
      {open &&
        createPortal(
          <div ref={list} className="z-90 max-h-[280px] overflow-y-auto rounded-2xl bg-panel p-1.5 text-ink shadow-pop">
            <div role="listbox" id={listId} aria-label={label} aria-busy={loading || undefined}>
              {shown.map((o, i) => (
                <div
                  key={o.value}
                  id={`${listId}-${i}`}
                  role="option"
                  aria-selected={o.value === value}
                  onMouseDown={(e) => {
                    e.preventDefault();
                    pick(o);
                  }}
                  onMouseEnter={() => setActive(i)}
                  className={cx(
                    "flex h-10 cursor-pointer items-center gap-2 rounded-[10px] px-2.5 text-[13.5px]",
                    i === at && "bg-panel-3",
                    o.value === value ? "font-[650]" : "font-medium",
                  )}
                >
                  <span className="min-w-0 flex-1 truncate">{o.label}</span>
                  {o.note && <span className="shrink-0 text-xs text-ink-3">{o.note}</span>}
                </div>
              ))}
            </div>
            {loading && shown.length === 0 && (
              <p role="status" className="flex items-center gap-2 px-2.5 py-2 text-[13px] text-ink-3">
                <Loader2 aria-hidden="true" className="size-3.5 shrink-0 animate-spin motion-reduce:animate-none" strokeWidth={2} />
                {labels.loadingMore}
              </p>
            )}
            {!loading && shown.length === 0 && <p className="px-2.5 py-2 text-[13px] text-ink-3">{labels.noResults}</p>}
          </div>,
          document.body,
        )}
    </div>
  );
}
