// tino-ui 2.22.1 (5dbf3c0). Không sửa tay: chạy sync
// Danh sách chọn bật ra dưới một nút (ô chọn nhóm ở thanh bên, ô website/tài khoản ở thanh trên).
// Bàn phím: mở thì focus mục đang chọn; mũi tên lên/xuống, Home/End chuyển mục; Enter chọn; Esc hoặc bấm ra
// ngoài thì đóng và trả focus về nút mở.
// Mục bị khoá (2.6.0, `disabled`): theo mẫu listbox của APG, phím mũi tên vẫn dừng ở mục khoá để người dùng trình đọc
// màn hình biết nó có (đọc "không khả dụng" nhờ aria-disabled), nhưng Enter, Space, bấm chuột đều không chọn.
import { useEffect, useId, useRef, type KeyboardEvent, type ReactNode, type RefObject } from "react";
import { closeOnOutside } from "../use-overlay";
import { cx, FOCUS_RING, type Tone } from "../utils";

export interface PickerOption {
  value: string;
  label: string;
  note?: string;
  /** Chấm trạng thái trước tên (VD website đang bị tấn công: "bad"). */
  tone?: Tone;
  /** (2.6.0) Mục bị khoá (VD tài khoản tạm khoá): chữ mờ, aria-disabled, không chọn được bằng chuột lẫn bàn phím. */
  disabled?: boolean;
}

/** Phần tử nhận Tab trong chân danh sách. */
const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select, textarea, [tabindex]:not([tabindex="-1"])';

const DOT: Record<Tone, string> = {
  ok: "bg-brand",
  warn: "bg-warn-bar",
  bad: "bg-bad-dot",
  info: "bg-info",
  off: "bg-ink-4",
};

export interface PickerListProps {
  open: boolean;
  onClose: () => void;
  /** Nút mở, để trả focus khi đóng bằng Esc. */
  trigger: RefObject<HTMLElement | null>;
  label: string;
  options: PickerOption[];
  value: string;
  onChange: (value: string) => void;
  /** Dưới danh sách, VD nút "Thêm website". */
  footer?: ReactNode;
  className?: string;
}

export function PickerList({ open, onClose, trigger, label, options, value, onChange, footer, className }: PickerListProps) {
  const list = useRef<HTMLDivElement>(null);
  const footerBox = useRef<HTMLDivElement>(null);
  const id = useId();
  // onClose mới nhất trong ref: cha vẽ lại (đếm số, đổi URL) không làm effect chạy lại và cướp focus.
  const close = useRef(onClose);
  useEffect(() => {
    close.current = onClose;
  }, [onClose]);

  useEffect(() => {
    if (!open) return;
    const items = list.current?.querySelectorAll<HTMLElement>('[role="option"]');
    const selected = list.current?.querySelector<HTMLElement>('[aria-selected="true"]');
    (selected ?? items?.[0])?.focus();
    const onDown = (e: MouseEvent) => {
      const t = e.target as Node;
      if (!list.current?.contains(t) && !trigger.current?.contains(t)) closeOnOutside(list.current, trigger.current, () => close.current());
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [open, trigger]);

  if (!open) return null;

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const items = Array.from(list.current?.querySelectorAll<HTMLElement>('[role="option"]') ?? []);
    const at = items.indexOf(document.activeElement as HTMLElement);
    const go = (i: number) => items[(i + items.length) % items.length]?.focus();
    if (e.key === "Escape") {
      e.stopPropagation();
      onClose();
      trigger.current?.focus();
    } else if (e.key === "Tab") {
      // Tab từ danh sách tới chân (VD "Thêm website"); Tab ra khỏi chân thì đóng.
      const inFooter = footerBox.current?.contains(document.activeElement) ?? false;
      const extra = footerBox.current?.querySelector<HTMLElement>(FOCUSABLE);
      if (!e.shiftKey && !inFooter && extra) {
        e.preventDefault();
        extra.focus();
      } else if (e.shiftKey && inFooter) {
        e.preventDefault();
        (items.find((item) => item.getAttribute("aria-selected") === "true") ?? items[0])?.focus();
      } else onClose();
      return;
    } else if (e.key === "ArrowDown") go(at + 1);
    else if (e.key === "ArrowUp") go(at - 1);
    else if (e.key === "Home") go(0);
    else if (e.key === "End") go(items.length - 1);
    else return;
    e.preventDefault();
  };

  return (
    <div
      ref={list}
      onKeyDown={onKeyDown}
      className={cx("absolute top-full z-50 mt-1 rounded-2xl bg-panel p-1.5 text-ink shadow-pop [--color-focus:var(--color-ink)]", className)}
    >
      <div role="listbox" id={id} aria-label={label} className="flex max-h-[min(60vh,420px)] flex-col overflow-y-auto">
        {options.map((o) => {
          const on = o.value === value;
          return (
            <button
              key={o.value}
              type="button"
              role="option"
              aria-selected={on}
              aria-disabled={o.disabled || undefined}
              tabIndex={-1}
              onClick={() => {
                if (o.disabled) return;
                onChange(o.value);
                onClose();
                trigger.current?.focus();
              }}
              className={cx(
                "flex h-10 w-full shrink-0 items-center gap-2 rounded-[10px] px-2.5 text-left text-[13.5px]",
                FOCUS_RING,
                on ? "bg-brand-50 font-[650]" : "font-medium",
                o.disabled ? "cursor-not-allowed text-ink-3" : "hover:bg-panel-3",
              )}
            >
              {o.tone && <i className={cx("size-2 shrink-0 rounded-full", DOT[o.tone])} />}
              <span className="min-w-0 flex-1 truncate">{o.label}</span>
              {o.note && <span className="shrink-0 text-xs font-medium text-ink-3">{o.note}</span>}
            </button>
          );
        })}
      </div>
      {footer && (
        // Bấm một mục ở chân (liên kết, nút) thì đóng danh sách.
        <div ref={footerBox} onClick={onClose} className="mt-1.5 border-t border-line pt-1.5">
          {footer}
        </div>
      )}
    </div>
  );
}
