// Shared drag handle button (44×44 touch target, `touch-action: none`, `aria-label`, `aria-pressed`)
// and screen-reader `aria-live="polite"` announcement region used by both Repeater and reorderable DataTables.
import { GripVertical } from "lucide-react";
import { cx, FOCUS_RING } from "../tino-ui";
import type { ReorderHandleBindings } from "./use-reorder-list";

export interface DragHandleProps extends ReorderHandleBindings {
  className?: string;
}

export function DragHandle({
  buttonRef,
  label,
  pressed,
  disabled,
  onPointerDown,
  onKeyDown,
  className,
}: DragHandleProps) {
  return (
    <button
      ref={buttonRef}
      type="button"
      aria-label={label}
      aria-pressed={pressed}
      disabled={disabled}
      onPointerDown={onPointerDown}
      onKeyDown={onKeyDown}
      className={cx(
        "inline-grid size-11 min-h-11 min-w-11 shrink-0 touch-none place-items-center rounded-tile transition-colors select-none",
        pressed
          ? "cursor-grabbing bg-brand-50 text-brand-ink ring-2 ring-brand-ink ring-inset"
          : "cursor-grab text-ink-3 hover:bg-panel-3 hover:text-ink active:cursor-grabbing",
        "disabled:cursor-not-allowed disabled:bg-transparent disabled:text-ink-4",
        FOCUS_RING,
        className,
      )}
    >
      <GripVertical aria-hidden="true" className="size-4" strokeWidth={2} />
    </button>
  );
}

export function ReorderLiveRegion({ message }: { message: string }) {
  return (
    <div role="status" aria-live="polite" aria-atomic="true" className="sr-only">
      {message}
    </div>
  );
}
