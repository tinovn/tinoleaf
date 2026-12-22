// tino-ui 2.23.0 (3f28dfe). Không sửa tay: chạy sync
// Định vị lớp nổi (Menu, Popover, Tooltip, Combobox) theo phần tử neo, bằng position: fixed trong portal ra
// <body>: không bị cắt bởi overflow của cha, không lệch khi cha có backdrop-filter hay transform.
// Đặt dưới neo; thiếu chỗ thì lật lên trên; luôn kẹp trong khung nhìn (lề 8 px).
// Toạ độ gán thẳng vào style của phần tử nổi trong layout effect (trước khi vẽ, không setState, không vẽ lại);
// tính lại khi cuộn (mọi cha), đổi khổ khung nhìn và khi phần tử nổi tự đổi kích thước (VD nội dung tải sau).
import { useLayoutEffect, useRef, type RefObject } from "react";

export type Placement = "bottom-start" | "bottom-end" | "top-start" | "top-end";

const GAP = 6;
const EDGE = 8;

export function placeFloating(
  anchor: { top: number; bottom: number; left: number; right: number },
  size: { width: number; height: number },
  viewport: { width: number; height: number },
  placement: Placement,
): { top: number; left: number; side: "top" | "bottom" } {
  const below = viewport.height - anchor.bottom - GAP - EDGE;
  const above = anchor.top - GAP - EDGE;
  const top = placement.startsWith("top")
    ? above >= size.height || above > below
    : below < size.height && above > below;
  const y = top ? anchor.top - GAP - size.height : anchor.bottom + GAP;
  const x = placement.endsWith("end") ? anchor.right - size.width : anchor.left;
  return {
    top: Math.max(EDGE, Math.min(y, viewport.height - size.height - EDGE)),
    left: Math.max(EDGE, Math.min(x, viewport.width - size.width - EDGE)),
    side: top ? "top" : "bottom",
  };
}

/** Đo lại kích thước phần tử nổi theo neo và gán toạ độ cố định (nội bộ, không export ra barrel). */
export function updateFloatingPosition(
  anchor: HTMLElement | null,
  floating: HTMLElement | null,
  placement: Placement = "bottom-start",
  matchWidth = false,
): void {
  if (!anchor || !floating) return;
  const rect = anchor.getBoundingClientRect();
  // Ra khỏi luồng trước khi đo: còn trong luồng của <body> thì offsetWidth là bề rộng cả trang.
  floating.style.position = "fixed";
  if (matchWidth) floating.style.width = `${rect.width}px`;
  const p = placeFloating(
    rect,
    { width: floating.offsetWidth, height: floating.offsetHeight },
    { width: window.innerWidth, height: window.innerHeight },
    placement,
  );
  floating.style.top = `${p.top}px`;
  floating.style.left = `${p.left}px`;
  floating.dataset.side = p.side;
}

/** Trả ref để gắn vào lớp nổi; hook tự gán toạ độ cho nó khi `open`. */
export function useFloating<T extends HTMLElement = HTMLDivElement>(
  open: boolean,
  anchor: RefObject<HTMLElement | null>,
  placement: Placement = "bottom-start",
  matchWidth = false,
): RefObject<T | null> {
  const floating = useRef<T>(null);
  useLayoutEffect(() => {
    if (!open) return;
    const update = () => updateFloatingPosition(anchor.current, floating.current, placement, matchWidth);
    update();
    const f = floating.current;
    const ro = typeof ResizeObserver === "function" && f ? new ResizeObserver(update) : null;
    if (ro && f) ro.observe(f);
    window.addEventListener("resize", update);
    window.addEventListener("scroll", update, true);
    return () => {
      ro?.disconnect();
      window.removeEventListener("resize", update);
      window.removeEventListener("scroll", update, true);
    };
  }, [open, anchor, placement, matchWidth]);
  return floating;
}
