// Shared drag-and-drop and keyboard reordering hook for both Repeater fields and reorderable DataTables.
// - Pointer events (mouse, touch, pen) start only on the drag handle (`touch-action: none`), show a drop
//   indicator without oscillating variable-height cards, and auto-scroll near scroll-container or viewport edges.
// - Keyboard reordering on the handle: Space/Enter picks up, ArrowUp/ArrowDown moves one step with scrollIntoView,
//   Home/End jumps to first/last, Space/Enter drops, Escape cancels and returns to the original slot.
// - Focus stays on the active handle throughout; `aria-live="polite"` announces every state transition by locale.
import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import type { Text } from "../i18n";

export function arrayMove<T>(items: readonly T[], fromIndex: number, toIndex: number): T[] {
  if (fromIndex === toIndex || fromIndex < 0 || toIndex < 0 || fromIndex >= items.length || toIndex >= items.length) {
    return [...items];
  }
  const next = [...items];
  const [moved] = next.splice(fromIndex, 1);
  next.splice(toIndex, 0, moved!);
  return next;
}

export type DropPosition = "before" | "after" | null;

interface ActiveDrag {
  mode: "pointer" | "keyboard";
  key: string;
  label: string;
  startIndex: number;
  currentIndex: number;
  pointerId?: number;
}

export interface UseReorderListOptions {
  /** Stable keys in current committed order (client UIDs for Repeater, `row._key` for DataTable). */
  keys: readonly string[];
  /** Human-readable labels aligned with `keys`, used in handle `aria-label` and `aria-live` sentences. */
  labels: readonly string[];
  /** Locale dictionary from `useText()` or `FieldContext.text`. */
  text: Text;
  /** Optional per-item guard (e.g. `row._can.update` on tables). Defaults to all items draggable. */
  canDrag?: (index: number) => boolean;
  /** Disables all pointer, keyboard, and button reordering (e.g. disabled Repeater or in-flight `_reorder`). */
  disabled?: boolean;
  /** Called once when a reorder finishes (pointer drop, keyboard drop, or Move Up/Down button). */
  onCommit: (fromIndex: number, toIndex: number) => void;
}

export interface ReorderHandleBindings {
  buttonRef: (el: HTMLButtonElement | null) => void;
  label: string;
  pressed: boolean;
  disabled: boolean;
  onPointerDown: (e: PointerEvent<HTMLButtonElement>) => void;
  onKeyDown: (e: KeyboardEvent<HTMLButtonElement>) => void;
}

export interface ReorderListController {
  /** Visual index mapping into the caller's items (live-reordered during keyboard grab, identity otherwise). */
  displayOrder: number[];
  /** Latest polite screen-reader announcement. */
  announcement: string;
  /** Active drag mode if a drag/grab is currently in progress. */
  activeMode: "pointer" | "keyboard" | null;
  /** True when the item with `key` is currently picked up (pointer or keyboard). */
  isDraggingKey: (key: string) => boolean;
  /** Drop indicator placement for a visual slot during pointer drag. */
  dropPositionAt: (index: number) => DropPosition;
  /** Register the DOM container of an item (card element or `<tr>`) for pointer hit-testing and auto-scroll. */
  registerItemEl: (key: string, el: HTMLElement | null) => void;
  /** Props for the `<DragHandle>` button of the item at `displayIndex` with key `key`. */
  getHandleProps: (key: string, displayIndex: number, committedIndex: number) => ReorderHandleBindings;
  /** Move an item up (-1) or down (+1) via explicit buttons or row-menu items and announce the move. */
  moveByButton: (committedIndex: number, delta: -1 | 1) => void;
}

const AUTO_SCROLL_EDGE_PX = 56;
const AUTO_SCROLL_STEP_PX = 10;
const FALLBACK_ITEM_HEIGHT_PX = 48;

function findScrollContainer(el: HTMLElement | null): HTMLElement | null {
  let node = el?.parentElement ?? null;
  while (node && node !== document.body && node !== document.documentElement) {
    const style = window.getComputedStyle(node);
    if (/(auto|scroll)/.test(style.overflowY) && node.scrollHeight > node.clientHeight) {
      return node;
    }
    node = node.parentElement;
  }
  return null;
}

function computePointerTargetIndex(
  keys: readonly string[],
  itemEls: ReadonlyMap<string, HTMLElement>,
  startIndex: number,
  startY: number,
  clientY: number,
): number {
  const rects = keys.map((k) => itemEls.get(k)?.getBoundingClientRect());
  const hasMeasuredGeometry = rects.some((r) => r !== undefined && r.height > 0);
  if (!hasMeasuredGeometry) {
    const deltaSteps = Math.round((clientY - startY) / FALLBACK_ITEM_HEIGHT_PX);
    return Math.max(0, Math.min(keys.length - 1, startIndex + deltaSteps));
  }
  let target = startIndex;
  for (let i = 0; i < rects.length; i++) {
    const rect = rects[i];
    if (!rect || rect.height <= 0) continue;
    const mid = rect.top + rect.height / 2;
    if (i < startIndex && clientY < mid) {
      target = Math.min(target, i);
    } else if (i > startIndex && clientY > mid) {
      target = Math.max(target, i);
    }
  }
  return target;
}

export function useReorderList({
  keys,
  labels,
  text,
  canDrag,
  disabled = false,
  onCommit,
}: UseReorderListOptions): ReorderListController {
  const [active, setActive] = useState<ActiveDrag | null>(null);
  const [announcement, setAnnouncement] = useState("");
  const [focusTarget, setFocusTarget] = useState<{ key: string; scroll: boolean; seq: number } | null>(null);

  const itemElsRef = useRef<Map<string, HTMLElement>>(new Map());
  const handleElsRef = useRef<Map<string, HTMLButtonElement>>(new Map());
  const activeRef = useRef<ActiveDrag | null>(null);
  const pointerStartYRef = useRef(0);
  const pointerLastYRef = useRef(0);
  const scrollContainerRef = useRef<HTMLElement | null>(null);
  const rafRef = useRef<number | null>(null);
  const lastFocusSeqRef = useRef(0);

  const latestRef = useRef({ keys, labels, text, onCommit });
  useEffect(() => {
    latestRef.current = { keys, labels, text, onCommit };
  }, [keys, labels, text, onCommit]);

  const setActiveSync = useCallback((next: ActiveDrag | null) => {
    activeRef.current = next;
    setActive(next);
  }, []);

  const requestFocus = useCallback((key: string, scroll: boolean) => {
    setFocusTarget((prev) => ({ key, scroll, seq: (prev?.seq ?? 0) + 1 }));
  }, []);

  // Restore focus (and scroll into view on keyboard moves) after React commits reordered DOM nodes.
  useEffect(() => {
    if (!focusTarget || focusTarget.seq === lastFocusSeqRef.current) return;
    lastFocusSeqRef.current = focusTarget.seq;
    const handle = handleElsRef.current.get(focusTarget.key);
    if (!handle) return;
    handle.focus({ preventScroll: !focusTarget.scroll });
    if (focusTarget.scroll) {
      handle.scrollIntoView?.({ block: "nearest" });
    }
  }, [focusTarget, keys, active]);

  // Cancel any stale drag if the item disappears or reordering becomes disabled.
  const effectiveActive = useMemo(() => {
    if (!active || disabled) return null;
    if (!keys.includes(active.key) || active.startIndex >= keys.length) return null;
    return active;
  }, [active, disabled, keys]);

  useEffect(() => {
    activeRef.current = effectiveActive;
  }, [effectiveActive]);

  const stopAutoScroll = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
  }, []);

  // Window pointer tracking & edge auto-scroll while pointer dragging.
  const pointerDragging = effectiveActive?.mode === "pointer";
  useEffect(() => {
    if (!pointerDragging) {
      stopAutoScroll();
      return;
    }

    const tickScroll = () => {
      const drag = activeRef.current;
      if (!drag || drag.mode !== "pointer") {
        rafRef.current = null;
        return;
      }
      const y = pointerLastYRef.current;
      const container = scrollContainerRef.current;
      let delta = 0;
      if (container) {
        const rect = container.getBoundingClientRect();
        if (y < rect.top + AUTO_SCROLL_EDGE_PX) delta = -AUTO_SCROLL_STEP_PX;
        else if (y > rect.bottom - AUTO_SCROLL_EDGE_PX) delta = AUTO_SCROLL_STEP_PX;
        if (delta !== 0) container.scrollTop += delta;
      } else {
        const vh = window.innerHeight || 0;
        if (vh > 0) {
          if (y < AUTO_SCROLL_EDGE_PX) delta = -AUTO_SCROLL_STEP_PX;
          else if (y > vh - AUTO_SCROLL_EDGE_PX) delta = AUTO_SCROLL_STEP_PX;
          if (delta !== 0) window.scrollBy?.(0, delta);
        }
      }
      if (delta !== 0) {
        const { keys: curKeys } = latestRef.current;
        const nextIndex = computePointerTargetIndex(
          curKeys,
          itemElsRef.current,
          drag.startIndex,
          pointerStartYRef.current,
          y,
        );
        if (nextIndex !== drag.currentIndex) {
          setActiveSync({ ...drag, currentIndex: nextIndex });
        }
        rafRef.current = requestAnimationFrame(tickScroll);
      } else {
        rafRef.current = null;
      }
    };

    const ensureAutoScroll = () => {
      if (rafRef.current === null) {
        rafRef.current = requestAnimationFrame(tickScroll);
      }
    };

    const onPointerMove = (e: globalThis.PointerEvent) => {
      const drag = activeRef.current;
      if (!drag || drag.mode !== "pointer") return;
      if (drag.pointerId !== undefined && e.pointerId !== undefined && e.pointerId !== drag.pointerId) return;
      pointerLastYRef.current = e.clientY;
      const { keys: curKeys } = latestRef.current;
      const nextIndex = computePointerTargetIndex(
        curKeys,
        itemElsRef.current,
        drag.startIndex,
        pointerStartYRef.current,
        e.clientY,
      );
      if (nextIndex !== drag.currentIndex) {
        setActiveSync({ ...drag, currentIndex: nextIndex });
      }
      ensureAutoScroll();
    };

    const finishPointer = (cancelled: boolean) => {
      stopAutoScroll();
      const drag = activeRef.current;
      if (!drag || drag.mode !== "pointer") return;
      setActiveSync(null);
      const { keys: curKeys, text: curText, onCommit: commit } = latestRef.current;
      if (cancelled) {
        setAnnouncement(curText.reorderCancelled(drag.label, drag.startIndex + 1, curKeys.length));
      } else {
        if (drag.currentIndex !== drag.startIndex) {
          commit(drag.startIndex, drag.currentIndex);
        }
        setAnnouncement(curText.reorderDropped(drag.label, drag.currentIndex + 1, curKeys.length));
      }
      requestFocus(drag.key, false);
    };

    const onPointerUp = (e: globalThis.PointerEvent) => {
      const drag = activeRef.current;
      if (!drag || drag.mode !== "pointer") return;
      if (drag.pointerId !== undefined && e.pointerId !== undefined && e.pointerId !== drag.pointerId) return;
      finishPointer(false);
    };

    const onPointerCancel = (e: globalThis.PointerEvent) => {
      const drag = activeRef.current;
      if (!drag || drag.mode !== "pointer") return;
      if (drag.pointerId !== undefined && e.pointerId !== undefined && e.pointerId !== drag.pointerId) return;
      finishPointer(true);
    };

    const onKeyDown = (e: globalThis.KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        finishPointer(true);
      }
    };

    window.addEventListener("pointermove", onPointerMove);
    window.addEventListener("pointerup", onPointerUp);
    window.addEventListener("pointercancel", onPointerCancel);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      stopAutoScroll();
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", onPointerUp);
      window.removeEventListener("pointercancel", onPointerCancel);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [pointerDragging, requestFocus, setActiveSync, stopAutoScroll]);

  const registerItemEl = useCallback((key: string, el: HTMLElement | null) => {
    if (el) itemElsRef.current.set(key, el);
    else itemElsRef.current.delete(key);
  }, []);

  const displayOrder = useMemo(() => {
    const base = keys.map((_, i) => i);
    if (effectiveActive?.mode === "keyboard") {
      return arrayMove(base, effectiveActive.startIndex, effectiveActive.currentIndex);
    }
    return base;
  }, [effectiveActive, keys]);

  const isDraggingKey = useCallback(
    (key: string) => effectiveActive !== null && effectiveActive.key === key,
    [effectiveActive],
  );

  const dropPositionAt = useCallback(
    (index: number): DropPosition => {
      if (!effectiveActive || effectiveActive.mode !== "pointer") return null;
      if (effectiveActive.currentIndex === effectiveActive.startIndex) return null;
      if (index !== effectiveActive.currentIndex) return null;
      return effectiveActive.currentIndex < effectiveActive.startIndex ? "before" : "after";
    },
    [effectiveActive],
  );

  const moveByButton = useCallback(
    (committedIndex: number, delta: -1 | 1) => {
      if (disabled) return;
      const toIndex = committedIndex + delta;
      if (committedIndex < 0 || committedIndex >= keys.length || toIndex < 0 || toIndex >= keys.length) return;
      if (canDrag && !canDrag(committedIndex)) return;
      const label = labels[committedIndex] ?? "";
      setActiveSync(null);
      onCommit(committedIndex, toIndex);
      setAnnouncement(
        delta < 0
          ? text.reorderMovedUp(label, toIndex + 1, keys.length)
          : text.reorderMovedDown(label, toIndex + 1, keys.length),
      );
    },
    [canDrag, disabled, keys.length, labels, onCommit, setActiveSync, text],
  );

  const getHandleProps = useCallback(
    (key: string, displayIndex: number, committedIndex: number): ReorderHandleBindings => {
      const label = labels[committedIndex] ?? "";
      const itemDisabled = disabled || keys.length <= 1 || (canDrag !== undefined && !canDrag(committedIndex));
      const pressed = effectiveActive !== null && effectiveActive.key === key;

      return {
        buttonRef: (el: HTMLButtonElement | null) => {
          if (el) handleElsRef.current.set(key, el);
          else handleElsRef.current.delete(key);
        },
        label: text.reorderHandleLabel(displayIndex + 1, label),
        pressed,
        disabled: itemDisabled,
        onPointerDown: (e: PointerEvent<HTMLButtonElement>) => {
          if (itemDisabled) return;
          if (e.pointerType === "mouse" && e.button !== 0) return;
          e.preventDefault();
          e.stopPropagation();
          try {
            e.currentTarget.setPointerCapture?.(e.pointerId);
          } catch {
            // Synthetic pointer events in tests may not have an active pointerId.
          }
          pointerStartYRef.current = e.clientY;
          pointerLastYRef.current = e.clientY;
          scrollContainerRef.current = findScrollContainer(itemElsRef.current.get(key) ?? e.currentTarget);
          setActiveSync({
            mode: "pointer",
            key,
            label,
            startIndex: committedIndex,
            currentIndex: committedIndex,
            pointerId: e.pointerId,
          });
          setAnnouncement(text.reorderPickedUp(label, committedIndex + 1, keys.length));
        },
        onKeyDown: (e: KeyboardEvent<HTMLButtonElement>) => {
          if (itemDisabled) return;
          const drag = activeRef.current;
          const isThisKeyboard = drag?.mode === "keyboard" && drag.key === key;

          if (!isThisKeyboard) {
            if (e.key === " " || e.key === "Enter") {
              e.preventDefault();
              e.stopPropagation();
              setActiveSync({
                mode: "keyboard",
                key,
                label,
                startIndex: committedIndex,
                currentIndex: committedIndex,
              });
              setAnnouncement(text.reorderPickedUp(label, committedIndex + 1, keys.length));
            }
            return;
          }

          if (e.key === "ArrowUp") {
            e.preventDefault();
            e.stopPropagation();
            if (drag.currentIndex > 0) {
              const nextIndex = drag.currentIndex - 1;
              setActiveSync({ ...drag, currentIndex: nextIndex });
              setAnnouncement(text.reorderMovedUp(drag.label, nextIndex + 1, keys.length));
              requestFocus(key, true);
            }
          } else if (e.key === "ArrowDown") {
            e.preventDefault();
            e.stopPropagation();
            if (drag.currentIndex < keys.length - 1) {
              const nextIndex = drag.currentIndex + 1;
              setActiveSync({ ...drag, currentIndex: nextIndex });
              setAnnouncement(text.reorderMovedDown(drag.label, nextIndex + 1, keys.length));
              requestFocus(key, true);
            }
          } else if (e.key === "Home") {
            e.preventDefault();
            e.stopPropagation();
            if (drag.currentIndex > 0) {
              setActiveSync({ ...drag, currentIndex: 0 });
              setAnnouncement(text.reorderMovedUp(drag.label, 1, keys.length));
              requestFocus(key, true);
            }
          } else if (e.key === "End") {
            e.preventDefault();
            e.stopPropagation();
            const last = keys.length - 1;
            if (drag.currentIndex < last) {
              setActiveSync({ ...drag, currentIndex: last });
              setAnnouncement(text.reorderMovedDown(drag.label, last + 1, keys.length));
              requestFocus(key, true);
            }
          } else if (e.key === " " || e.key === "Enter") {
            e.preventDefault();
            e.stopPropagation();
            setActiveSync(null);
            if (drag.currentIndex !== drag.startIndex) {
              onCommit(drag.startIndex, drag.currentIndex);
            }
            setAnnouncement(text.reorderDropped(drag.label, drag.currentIndex + 1, keys.length));
            requestFocus(key, false);
          } else if (e.key === "Escape") {
            e.preventDefault();
            e.stopPropagation();
            setActiveSync(null);
            setAnnouncement(text.reorderCancelled(drag.label, drag.startIndex + 1, keys.length));
            requestFocus(key, false);
          }
        },
      };
    },
    [canDrag, disabled, effectiveActive, keys.length, labels, onCommit, requestFocus, setActiveSync, text],
  );

  return {
    displayOrder,
    announcement,
    activeMode: effectiveActive?.mode ?? null,
    isDraggingKey,
    dropPositionAt,
    registerItemEl,
    getHandleProps,
    moveByButton,
  };
}
