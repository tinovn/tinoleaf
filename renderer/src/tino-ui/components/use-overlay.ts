// tino-ui 2.14.0 (273b2ce). Không sửa tay: chạy sync
// Hành vi chung của lớp nổi khi đang mở, có NGĂN XẾP để lớp lồng nhau (Dialog trong Drawer, Popover trong Dialog)
// không giành phím của nhau: chỉ lớp trên cùng nhận Esc và bẫy Tab.
// - useLayer: Esc gọi onEscape (Popover, Tooltip, menu tài khoản…);
// - useOverlay: useLayer + bẫy focus trong `ref`, focus phần tử đầu khi mở, khoá cuộn trang nền (đếm theo số lớp),
//   đóng thì trả focus về phần tử đã có focus trước khi mở (Dialog, Drawer, ngăn kéo thanh bên).
import { useEffect, useRef, type RefObject } from "react";

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

const stack: symbol[] = [];
const handled = new WeakSet<Event>();
let locks = 0;
let savedOverflow = "";

function focusables(root: HTMLElement): HTMLElement[] {
  return Array.from(root.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(
    (el) => !el.hasAttribute("inert") && el.getAttribute("aria-hidden") !== "true",
  );
}

/** Đăng ký một lớp nổi đang mở; `onKey` chỉ được gọi khi lớp này ở trên cùng và phím chưa lớp nào xử lý. */
function useTopKey(open: boolean, onKey: (e: KeyboardEvent) => void) {
  const latest = useRef(onKey);
  useEffect(() => {
    latest.current = onKey;
  }, [onKey]);
  useEffect(() => {
    if (!open) return;
    const me = Symbol("layer");
    stack.push(me);
    const listener = (e: KeyboardEvent) => {
      if (handled.has(e) || stack[stack.length - 1] !== me) return;
      latest.current(e);
    };
    document.addEventListener("keydown", listener);
    return () => {
      document.removeEventListener("keydown", listener);
      const at = stack.lastIndexOf(me);
      if (at >= 0) stack.splice(at, 1);
    };
  }, [open]);
}

/** Lớp nổi không bẫy focus: Esc (khi ở trên cùng) gọi onEscape. */
export function useLayer(open: boolean, onEscape: () => void): void {
  useTopKey(open, (e) => {
    if (e.key !== "Escape") return;
    handled.add(e);
    onEscape();
  });
}

export interface OverlayOptions {
  /** Khoá cuộn trang nền (mặc định có). */
  lockScroll?: boolean;
  /** Bẫy focus trong ref (mặc định có). */
  trapFocus?: boolean;
  /** (2.6.0) Đọc lúc đóng: `current` là false thì không trả focus về phần tử trước khi mở (ngăn kéo đóng vì đổi trang). */
  returnFocus?: RefObject<boolean>;
}

export function useOverlay(
  open: boolean,
  ref: RefObject<HTMLElement | null>,
  onClose: () => void,
  { lockScroll = true, trapFocus = true, returnFocus }: OverlayOptions = {},
): void {
  useTopKey(open, (e) => {
    if (e.key === "Escape") {
      handled.add(e);
      onClose();
      return;
    }
    const root = ref.current;
    if (e.key !== "Tab" || !trapFocus || !root) return;
    handled.add(e);
    const list = focusables(root);
    const first = list[0];
    const last = list[list.length - 1];
    if (!first || !last) {
      e.preventDefault();
      return;
    }
    if (e.shiftKey && (document.activeElement === first || !root.contains(document.activeElement))) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && (document.activeElement === last || !root.contains(document.activeElement))) {
      e.preventDefault();
      first.focus();
    }
  });

  useEffect(() => {
    if (!open) return;
    const root = ref.current;
    const before = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    if (root && trapFocus) (focusables(root)[0] ?? root).focus();
    if (lockScroll) {
      if (locks === 0) {
        savedOverflow = document.body.style.overflow;
        document.body.style.overflow = "hidden";
      }
      locks++;
    }
    return () => {
      if (lockScroll) {
        locks = Math.max(0, locks - 1);
        if (locks === 0) document.body.style.overflow = savedOverflow;
      }
      // Cố ý đọc giá trị lúc đóng (không phải lúc mở): AppFrame ghi lý do đóng ngay trước khi đóng.
      // eslint-disable-next-line react-hooks/exhaustive-deps
      if (returnFocus?.current !== false && before && document.contains(before)) before.focus();
    };
  }, [open, ref, trapFocus, lockScroll, returnFocus]);
}

/** Đóng lớp nổi khi bấm ra ngoài (2.5.1). Lúc bấm mà focus đang ở trong lớp thì, sau khi trình duyệt xử lý xong cú bấm,
 *  trả focus về nút mở — trừ khi cú bấm đã đưa focus tới chỗ khác (ô nhập, nút, liên kết). Không vậy, lớp đóng lại
 *  làm focus rơi về <body> và người dùng bàn phím mất chỗ đứng. */
export function closeOnOutside(panel: HTMLElement | null, returnTo: HTMLElement | null, close: () => void): void {
  const inside = Boolean(panel?.contains(document.activeElement));
  close();
  if (!inside || !returnTo) return;
  window.setTimeout(() => {
    const active = document.activeElement;
    if (!active || active === document.body) returnTo.focus();
  }, 0);
}
