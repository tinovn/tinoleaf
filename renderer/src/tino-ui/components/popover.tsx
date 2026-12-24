// tino-ui 2.24.0 (703b729). Không sửa tay: chạy sync
// Popover (khung nổi không chặn trang, VD trợ giúp "?" hoặc sửa nhanh một ô) và Tooltip (chú thích nền tối, bo 10).
// Cả hai vẽ qua portal ra <body>, định vị bằng useFloating.
// Popover: hỗ trợ tự quản hoặc điều khiển từ ngoài (`open` + `onOpenChange`, 2.21.0). Nút mở có aria-expanded;
// Esc, bấm ra ngoài hoặc đặt `open=false` từ ngoài thì đóng và trả focus về nút mở (trừ khi bấm vào điều khiển khác).
// Tooltip: hiện khi rê chuột hoặc focus phần tử con, Esc ẩn; gắn aria-describedby vào phần tử con.
import {
  cloneElement,
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type ReactElement,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import { useFloating, type Placement } from "./floating";
import { useLayer } from "./use-overlay";
import { cx, FOCUS_RING } from "./utils";

export interface PopoverProps {
  /** Nhãn của nút mở (bắt buộc khi nút chỉ có icon) và của khung. */
  label: string;
  /** Nội dung nút mở. */
  trigger: ReactNode;
  children: ReactNode;
  placement?: Placement;
  /** (2.21.0) Trạng thái mở điều khiển từ ngoài; bỏ trống để Popover tự quản lý. */
  open?: boolean;
  /** (2.21.0) Gọi khi người dùng bấm nút mở, nhấn Esc hoặc bấm ra ngoài khung. */
  onOpenChange?: (open: boolean) => void;
  triggerClassName?: string;
  className?: string;
}

export function Popover({
  label,
  trigger,
  children,
  placement = "bottom-start",
  open: openProp,
  onOpenChange,
  triggerClassName,
  className,
}: PopoverProps) {
  const controlled = openProp !== undefined;
  const [innerOpen, setInnerOpen] = useState(false);
  const open = controlled ? openProp : innerOpen;
  const button = useRef<HTMLButtonElement>(null);
  const panel = useFloating(open, button, placement);
  const id = useId();

  const onOpenChangeRef = useRef(onOpenChange);
  useEffect(() => {
    onOpenChangeRef.current = onOpenChange;
  }, [onOpenChange]);

  const prevOpen = useRef(open);
  const closeReason = useRef<"escape" | "outside" | null>(null);
  const outsideHadFocus = useRef(false);
  const outsideTimer = useRef<number | null>(null);

  const requestOpen = useCallback(
    (next: boolean) => {
      if (!controlled) setInnerOpen(next);
      onOpenChangeRef.current?.(next);
    },
    [controlled],
  );

  useLayer(open, () => {
    closeReason.current = "escape";
    requestOpen(false);
  });

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      const t = e.target as Node;
      if (!panel.current?.contains(t) && !button.current?.contains(t)) {
        closeReason.current = "outside";
        outsideHadFocus.current = Boolean(panel.current?.contains(document.activeElement));
        requestOpen(false);
        // Nếu cha giữ open=true (bỏ qua onOpenChange(false)), xoá dấu để lần đóng từ ngoài về sau vẫn trả focus.
        window.setTimeout(() => {
          closeReason.current = null;
        }, 0);
      }
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [open, panel, requestOpen]);

  useEffect(() => {
    const wasOpen = prevOpen.current;
    prevOpen.current = open;
    if (open) {
      if (outsideTimer.current !== null) {
        window.clearTimeout(outsideTimer.current);
        outsideTimer.current = null;
      }
      return;
    }
    if (!wasOpen) return;
    const reason = closeReason.current;
    closeReason.current = null;
    if (reason === "outside") {
      if (!outsideHadFocus.current) return;
      outsideTimer.current = window.setTimeout(() => {
        outsideTimer.current = null;
        const active = document.activeElement;
        if ((!active || active === document.body) && button.current && document.contains(button.current)) {
          button.current.focus();
        }
      }, 0);
      return;
    }
    if (button.current && document.contains(button.current)) {
      button.current.focus();
    }
  }, [open]);

  useEffect(
    () => () => {
      if (outsideTimer.current !== null) window.clearTimeout(outsideTimer.current);
    },
    [],
  );

  return (
    <>
      <button
        ref={button}
        type="button"
        aria-label={label}
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        onClick={() => {
          closeReason.current = null;
          requestOpen(!open);
        }}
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
