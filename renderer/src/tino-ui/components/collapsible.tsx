// tino-ui 2.15.0 (5884dcc). Không sửa tay: chạy sync
import { ChevronDown } from "lucide-react";
import { useId, useState, type ReactNode } from "react";
import { cx, FOCUS_RING } from "./utils";

export interface CollapsibleProps {
  title: ReactNode;
  meta?: ReactNode;
  defaultOpen?: boolean;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  children: ReactNode;
  className?: string;
}

/** Khối gập/mở có tiêu đề dạng nút (aria-expanded, aria-controls) và vùng nội dung. */
export function Collapsible({
  title,
  meta,
  defaultOpen = false,
  open,
  onOpenChange,
  children,
  className,
}: CollapsibleProps) {
  const [innerOpen, setInnerOpen] = useState(defaultOpen);
  const isOpen = open ?? innerOpen;
  const btnId = useId();
  const panelId = useId();

  const toggle = () => {
    const next = !isOpen;
    if (open === undefined) setInnerOpen(next);
    onOpenChange?.(next);
  };

  return (
    <div className={cx("min-w-0", className)}>
      <button
        id={btnId}
        type="button"
        aria-expanded={isOpen}
        aria-controls={panelId}
        onClick={toggle}
        className={cx(
          "flex min-h-10 w-full cursor-pointer flex-wrap items-center justify-between gap-x-3 gap-y-1 rounded-tile px-1 py-2 text-left text-sm font-semibold text-ink transition-colors hover:text-brand-ink",
          FOCUS_RING,
        )}
      >
        <span className="flex min-w-0 max-w-full flex-auto items-start gap-2">
          <ChevronDown
            aria-hidden="true"
            className={cx("mt-0.5 size-4 shrink-0 text-ink-3 transition-transform duration-200", isOpen && "rotate-180")}
            strokeWidth={2}
          />
          <span className="min-w-0 flex-1 break-words">{title}</span>
        </span>
        {meta != null && (
          <span className="min-w-0 max-w-full break-words text-[13px] font-normal text-ink-3">{meta}</span>
        )}
      </button>
      <div id={panelId} role="region" aria-labelledby={btnId} hidden={!isOpen} className="pt-2">
        {children}
      </div>
    </div>
  );
}
