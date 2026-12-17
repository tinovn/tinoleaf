// tino-ui 2.19.0 (f729de5). Không sửa tay: chạy sync
// Ngăn kéo bên phải (khung chi tiết của mẫu danh sách + chi tiết): role="dialog" aria-modal, lớp mờ, Esc và bấm
// nền để đóng, bẫy focus, khoá cuộn, trả focus khi đóng (useOverlay). Rộng 480 (tối đa 100% khổ), cao hết màn.
import { X } from "lucide-react";
import { useId, useRef, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useLabels } from "../context/tino-ui-provider";
import { useOverlay } from "./use-overlay";
import { cx, FOCUS_RING } from "./utils";

export interface DrawerProps {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  /** Dòng phụ dưới tiêu đề (VD mã, thời gian). */
  sub?: ReactNode;
  children: ReactNode;
  /** Chân cố định (nút thao tác). */
  footer?: ReactNode;
  /** Bề rộng: "md" 480 (mặc định), "lg" 640. */
  size?: "md" | "lg";
}

export function Drawer({ open, onClose, title, sub, children, footer, size = "md" }: DrawerProps) {
  const labels = useLabels();
  const titleId = useId();
  const panel = useRef<HTMLDivElement>(null);
  useOverlay(open, panel, onClose);
  if (!open) return null;
  return createPortal(
    <div className="fixed inset-0 z-80">
      <div aria-hidden="true" onClick={onClose} className="absolute inset-0 bg-scrim" />
      <div
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className={cx(
          "absolute inset-y-0 right-0 flex w-full flex-col bg-panel text-ink shadow-pop focus:outline-hidden",
          size === "lg" ? "max-w-[640px]" : "max-w-[480px]",
        )}
      >
        <header className="flex items-start gap-3 border-b border-line px-6 pt-5 pb-4">
          <div className="min-w-0 flex-1">
            <h2 id={titleId} className="text-[17px] font-bold tracking-[-0.01em]">
              {title}
            </h2>
            {sub && <p className="mt-0.5 text-[13px] text-ink-3">{sub}</p>}
          </div>
          <button
            type="button"
            aria-label={labels.close}
            onClick={onClose}
            className={cx("-mr-1.5 grid size-8 shrink-0 place-items-center rounded-full text-ink-3 hover:bg-panel-3 hover:text-ink", FOCUS_RING)}
          >
            <X className="size-[18px]" strokeWidth={2} />
          </button>
        </header>
        <div className="min-h-0 flex-1 overflow-y-auto px-6 py-5">{children}</div>
        {footer && <footer className="flex flex-wrap justify-end gap-2.5 border-t border-line bg-panel-2 px-6 py-3">{footer}</footer>}
      </div>
    </div>,
    document.body,
  );
}
