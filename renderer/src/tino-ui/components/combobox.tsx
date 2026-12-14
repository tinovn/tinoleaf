// tino-ui 2.11.3 (424e9ec). Không sửa tay: chạy sync
// Ô chọn có tìm (chọn quan hệ: khách hàng, dự án, website…). role="combobox" + listbox, aria-activedescendant.
// Gõ để lọc (không phân biệt hoa thường, bỏ dấu); mũi tên lên/xuống chọn mục sáng; Enter chọn; Esc đóng
// (Esc lần nữa xoá chữ đang gõ). Danh sách vẽ qua portal, rộng bằng ô nhập.
import { ChevronDown } from "lucide-react";
import { useId, useRef, useState, type KeyboardEvent } from "react";
import { createPortal } from "react-dom";
import { useLabels } from "../context/tino-ui-provider";
import { fold } from "./data-table-state";
import { useFloating } from "./floating";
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
  className?: string;
}

export function Combobox({ label, id, value, onChange, options, placeholder, invalid, disabled, className }: ComboboxProps) {
  const labels = useLabels();
  const autoId = useId();
  const inputId = id ?? autoId;
  const listId = `${inputId}-list`;
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState<string | null>(null);
  const [active, setActive] = useState(0);
  const box = useRef<HTMLDivElement>(null);
  const list = useFloating(open, box, "bottom-start", true);

  const current = options.find((o) => o.value === value);
  const q = fold((query ?? "").trim());
  const shown = q ? options.filter((o) => fold(`${o.label} ${o.note ?? ""}`).includes(q)) : options;
  const at = Math.min(active, Math.max(0, shown.length - 1));

  const pick = (o: ComboboxOption | undefined) => {
    if (!o) return;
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
      else setQuery(null);
    }
  };

  return (
    <div
      ref={box}
      className={cx("relative flex h-[42px] w-full min-w-0 items-center", fieldBox({ within: true, invalid }), className)}
    >
      <input
        id={inputId}
        role="combobox"
        aria-label={label}
        aria-expanded={open}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={open && shown[at] ? `${listId}-${at}` : undefined}
        aria-invalid={invalid || undefined}
        disabled={disabled}
        autoComplete="off"
        value={query ?? current?.label ?? ""}
        placeholder={placeholder}
        onChange={(e) => {
          setQuery(e.target.value);
          setActive(0);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => {
          setOpen(false);
          setQuery(null);
        }}
        onKeyDown={onKey}
        className="h-[38px] min-w-0 flex-1 border-0 bg-transparent pl-3.5 text-sm placeholder:text-ink-3 focus:outline-hidden disabled:cursor-not-allowed"
      />
      <ChevronDown
        aria-hidden="true"
        className={cx("mr-3.5 size-4 shrink-0", disabled ? "text-ink-3" : "text-ink-2")}
        strokeWidth={2}
      />
      {open &&
        createPortal(
          <div ref={list} className="z-90 max-h-[280px] overflow-y-auto rounded-2xl bg-panel p-1.5 text-ink shadow-pop">
            <div role="listbox" id={listId} aria-label={label}>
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
              {shown.length === 0 && <p className="px-2.5 py-2 text-[13px] text-ink-3">{labels.noResults}</p>}
            </div>
          </div>,
          document.body,
        )}
    </div>
  );
}
