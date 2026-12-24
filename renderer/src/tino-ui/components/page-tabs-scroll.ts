// tino-ui 2.24.2 (f5162ce). Không sửa tay: chạy sync
// Toán căn giữa tab đang chọn và theo dõi mép mờ khi hàng cuộn ngang tràn (nội bộ, không xuất ra index.ts).
import { useCallback, useEffect, useRef, useState, type RefObject } from "react";

export interface CenterTabInput {
  /** Khoảng cách từ mép trái hàng tab tới mép trái tab đang chọn (px). */
  tabOffsetLeft: number;
  /** Bề rộng tab đang chọn (px). */
  tabOffsetWidth: number;
  /** Bề rộng vùng nhìn thấy của hàng tab (px). */
  rowClientWidth: number;
  /** Tổng bề rộng nội dung cuộn của hàng tab (px). */
  rowScrollWidth: number;
}

/**
 * Tính `scrollLeft` đưa tâm tab đang chọn về đúng tâm vùng nhìn thấy của hàng tab,
 * kẹp trong `[0, rowScrollWidth - rowClientWidth]`. Trả `null` khi hàng không tràn ngang.
 */
export function centerTabScrollLeft({
  tabOffsetLeft,
  tabOffsetWidth,
  rowClientWidth,
  rowScrollWidth,
}: CenterTabInput): number | null {
  const maxScroll = rowScrollWidth - rowClientWidth;
  if (rowClientWidth <= 0 || maxScroll <= 0) return null;
  const target = tabOffsetLeft - (rowClientWidth - tabOffsetWidth) / 2;
  return Math.max(0, Math.min(target, maxScroll));
}

export interface ScrollEdgesInput {
  scrollLeft: number;
  clientWidth: number;
  scrollWidth: number;
  epsilon?: number;
}

export interface ScrollEdges {
  left: boolean;
  right: boolean;
}

export type FadeSurface = "canvas" | "panel";

/** Tính trạng thái còn nội dung bị khuất ở mép trái / mép phải của hàng cuộn ngang. */
export function scrollEdges({ scrollLeft, clientWidth, scrollWidth, epsilon = 1 }: ScrollEdgesInput): ScrollEdges {
  if (clientWidth <= 0 || scrollWidth <= clientWidth + epsilon) {
    return { left: false, right: false };
  }
  return {
    left: scrollLeft > epsilon,
    right: scrollLeft < scrollWidth - clientWidth - epsilon,
  };
}

/** Bề rộng thật của các tab trong hàng. Không dùng thẳng `scrollWidth`: viên nền đang trượt từ tab cũ cũng được tính vào đó,
 *  nên vừa bỏ chọn tab cuối là hàng bị coi là tràn dù còn đủ chỗ. */
function tabsWidth(row: HTMLElement): number {
  const last = [...row.querySelectorAll<HTMLElement>('[role="tab"]')].at(-1);
  const end = last ? last.offsetLeft + last.offsetWidth : 0;
  return end > 0 ? Math.min(end, row.scrollWidth) : row.scrollWidth;
}

export function readScrollEdges(el: HTMLElement | null): ScrollEdges {
  if (!el) return { left: false, right: false };
  return scrollEdges({
    scrollLeft: el.scrollLeft,
    clientWidth: el.clientWidth,
    scrollWidth: tabsWidth(el),
  });
}

/** (2.24.1) Thu gọn hàng tab (thuộc tính `data-tabs-tight`) khi dạng đầy đủ không đủ chỗ. Luôn đo ở dạng đầy đủ nên kết quả chỉ
 *  phụ thuộc bề rộng đang có, không bật tắt qua lại. */
export function fitTabRow(row: HTMLElement) {
  row.removeAttribute("data-tabs-tight");
  if (row.clientWidth > 0 && tabsWidth(row) > row.clientWidth + 1) row.setAttribute("data-tabs-tight", "");
}

/**
 * Theo dõi mép mờ hai bên của hàng cuộn ngang qua một ResizeObserver duy nhất, sự kiện scroll và tải font web.
 * Truyền `onLayout` nếu cần căn lại vị trí cuộn khi đổi kích thước hoặc font tải xong; `outerRef` là khung ngoài khi hàng ôm
 * vừa nội dung (khung rộng ra mà hàng không đổi cỡ).
 */
export function useScrollEdges(
  ref: RefObject<HTMLElement | null>,
  depsKey: string | number,
  onLayout?: () => void,
  outerRef?: RefObject<HTMLElement | null>,
): { edges: ScrollEdges; refresh: () => void } {
  const [edges, setEdges] = useState<ScrollEdges>({ left: false, right: false });
  const layoutRef = useRef(onLayout);
  useEffect(() => {
    layoutRef.current = onLayout;
  }, [onLayout]);

  const refresh = useCallback(() => {
    const next = readScrollEdges(ref.current);
    setEdges((prev) => (prev.left === next.left && prev.right === next.right ? prev : next));
  }, [ref]);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const sync = () => {
      layoutRef.current?.();
      refresh();
    };
    refresh();
    el.addEventListener("scroll", refresh, { passive: true });
    const ro = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(sync);
    ro?.observe(el);
    if (outerRef?.current) ro?.observe(outerRef.current);
    // Font tải xong có thể làm rộng chữ mà không đổi bề rộng khung hàng (ResizeObserver không báo).
    let active = true;
    const fonts = typeof document !== "undefined" ? document.fonts : undefined;
    const onFontsDone = () => {
      if (active) sync();
    };
    if (fonts && fonts.status !== "loaded") {
      void fonts.ready.then(onFontsDone);
    }
    fonts?.addEventListener?.("loadingdone", onFontsDone);
    return () => {
      active = false;
      el.removeEventListener("scroll", refresh);
      ro?.disconnect();
      fonts?.removeEventListener?.("loadingdone", onFontsDone);
    };
  }, [ref, outerRef, refresh, depsKey]);

  return { edges, refresh };
}
