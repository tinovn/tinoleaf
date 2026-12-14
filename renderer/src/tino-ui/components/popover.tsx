// tino-ui 2.12.0 (b5a9cca). Không sửa tay: chạy sync
// Popover (khung nổi không chặn trang, VD trợ giúp "?") và Tooltip (chú thích nền tối, bo 10).
// Cả hai vẽ qua portal ra <body>, định vị bằng useFloating.
// Popover: nút mở có aria-expanded; Esc hoặc bấm ra ngoài thì đóng và trả focus về nút.
// Tooltip: hiện khi rê chuột hoặc focus phần tử con, Esc ẩn; gắn aria-describedby vào phần tử con.
import {
  cloneElement,
  useEffect,
  useId,
  useRef,
  useState,
  type ReactElement,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import { useFloating, type Placement } from "./floating";
import { useLayer, closeOnOutside } from "./use-overlay";
import { cx, FOCUS_RING } from "./utils";

export interface PopoverProps {
  /** Nhãn của nút mở (bắt buộc khi nút chỉ có icon) và của khung. */
  label: string;
  /** Nội dung nút mở. */
  trigger: ReactNode;
  children: ReactNode;
  placement?: Placement;
  triggerClassName?: string;
  className?: string;
}

export function Popover({ label, trigger, children, placement = "bottom-start", triggerClassName, className }: PopoverProps) {
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const panel = useFloating(open, button, placement);
  const id = useId();

  useLayer(open, () => {
    setOpen(false);
    button.current?.focus();
  });
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      const t = e.target as Node;
      if (!panel.current?.contains(t) && !button.current?.contains(t)) closeOnOutside(panel.current, button.current, () => setOpen(false));
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [open, panel]);

  return (
    <>
      <button
        ref={button}
        type="button"
        aria-label={label}
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        onClick={() => setOpen(!open)}
        className={cx(FOCUS_RING, triggerClassName)}
      >
        {trigger}
      </button>
      {open &&
        createPortal(
          <div
            ref={panel}
            id={id}
            role="dialog"
            aria-label={label}
            className={cx("z-90 w-max max-w-[min(340px,calc(100vw-16px))] rounded-2xl bg-panel p-4 text-sm text-ink shadow-pop", className)}
          >
            {children}
          </div>,
          document.body,
        )}
    </>
  );
}

export interface TooltipProps {
  /** Chữ chú thích. */
  label: ReactNode;
  /** Một phần tử nhận focus được (nút, liên kết). */
  children: ReactElement<{ "aria-describedby"?: string }>;
  placement?: Placement;
}

export function Tooltip({ label, children, placement = "top-start" }: TooltipProps) {
  const [open, setOpen] = useState(false);
  const anchor = useRef<HTMLSpanElement>(null);
  const tip = useFloating(open, anchor, placement);
  const id = useId();

  useLayer(open, () => setOpen(false));

  return (
    <span
      ref={anchor}
      className="inline-flex"
      onMouseEnter={() => setOpen(true)}
      onMouseLeave={() => setOpen(false)}
      onFocus={() => setOpen(true)}
      onBlur={() => setOpen(false)}
    >
      {cloneElement(children, { "aria-describedby": id })}
      {createPortal(
        <span
          ref={tip}
          id={id}
          role="tooltip"
          hidden={!open}
          className="pointer-events-none z-95 rounded-[10px] bg-tip px-3 py-[7px] text-[13px] font-medium whitespace-nowrap text-tip-fg"
        >
          {label}
        </span>,
        document.body,
      )}
    </span>
  );
}
