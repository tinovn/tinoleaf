// tino-ui 2.21.0 (fb38f53). Không sửa tay: chạy sync
// Menu thả xuống (role="menu") và RowActions (nút "…" ở cuối hàng bảng).
// Bàn phím: mũi tên xuống trên nút thì mở và vào mục đầu; trong menu: mũi tên lên/xuống (vòng), Home/End;
// Enter chọn; Esc đóng và trả focus về nút; Tab hoặc bấm ra ngoài thì đóng.
// Vẽ qua portal ra <body>, định vị bằng useFloating.
import { MoreHorizontal } from "lucide-react";
import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useLabels, useTinoLink } from "../context/tino-ui-provider";
import { useFloating, type Placement } from "./floating";
import { closeOnOutside } from "./use-overlay";
import { cx, FOCUS_RING } from "./utils";

export interface MenuItem {
  key: string;
  label: ReactNode;
  icon?: ReactNode;
  /** Bấm thì gọi; hoặc dùng href để chuyển trang qua Link của app. */
  onSelect?: () => void;
  href?: string;
  tone?: "danger";
  disabled?: boolean;
}

export interface MenuProps {
  /** Nhãn của menu và (nếu nút chỉ có icon) của nút mở. */
  label: string;
  items: MenuItem[];
  /** Nội dung nút mở; mặc định icon "…". */
  children?: ReactNode;
  triggerClassName?: string;
  placement?: Placement;
}

const ITEM =
  "flex h-10 w-full items-center gap-2.5 rounded-[10px] px-2.5 text-left text-[13.5px] font-medium focus:outline-hidden hover:bg-panel-3 focus-visible:bg-panel-3 disabled:opacity-40";

export function Menu({ label, items, children, triggerClassName, placement = "bottom-end" }: MenuProps) {
  const { Link } = useTinoLink();
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const panel = useFloating(open, trigger, placement);
  const id = useId();

  const entries = () => Array.from(panel.current?.querySelectorAll<HTMLElement>('[role="menuitem"]:not([disabled])') ?? []);
  const close = (focusTrigger: boolean) => {
    setOpen(false);
    if (focusTrigger) trigger.current?.focus();
  };

  useEffect(() => {
    if (!open) return;
    panel.current?.querySelector<HTMLElement>('[role="menuitem"]:not([disabled])')?.focus();
    const onDown = (e: MouseEvent) => {
      const t = e.target as Node;
      if (!panel.current?.contains(t) && !trigger.current?.contains(t)) closeOnOutside(panel.current, trigger.current, () => setOpen(false));
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [open, panel]);

  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const list = entries();
    const at = list.indexOf(document.activeElement as HTMLElement);
    const go = (i: number) => list[(i + list.length) % list.length]?.focus();
    if (e.key === "Escape") close(true);
    else if (e.key === "Tab") return close(true);
    else if (e.key === "ArrowDown") go(at + 1);
    else if (e.key === "ArrowUp") go(at - 1);
    else if (e.key === "Home") go(0);
    else if (e.key === "End") go(list.length - 1);
    else return;
    e.preventDefault();
    e.stopPropagation();
  };

  return (
    <>
      <button
        ref={trigger}
        type="button"
        aria-label={children ? undefined : label}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        onClick={() => setOpen(!open)}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown" && !open) {
            e.preventDefault();
            setOpen(true);
          }
        }}
        className={cx(
          children ? "" : "grid size-8 place-items-center rounded-full text-ink-3 hover:bg-panel-3 hover:text-ink",
          FOCUS_RING,
          triggerClassName,
        )}
      >
        {children ?? <MoreHorizontal className="size-[18px]" strokeWidth={2} />}
      </button>
      {open &&
        createPortal(
          <div
            ref={panel}
            id={id}
            role="menu"
            aria-label={label}
            onKeyDown={onKey}
            className="z-90 min-w-[200px] rounded-2xl bg-panel p-1.5 text-ink shadow-pop"
          >
            {items.map((it) => {
              const cls = cx(ITEM, it.tone === "danger" ? "text-bad" : "text-ink");
              const body = (
                <>
                  {it.icon && <span className="grid size-[18px] shrink-0 place-items-center">{it.icon}</span>}
                  <span className="min-w-0 flex-1 truncate">{it.label}</span>
                </>
              );
              return it.href && !it.disabled ? (
                <Link key={it.key} role="menuitem" tabIndex={-1} href={it.href} className={cls} onClick={() => close(false)}>
                  {body}
                </Link>
              ) : (
                <button
                  key={it.key}
                  type="button"
                  role="menuitem"
                  tabIndex={-1}
                  disabled={it.disabled}
                  className={cls}
                  onClick={() => {
                    close(true);
                    it.onSelect?.();
                  }}
                >
                  {body}
                </button>
              );
            })}
          </div>,
          document.body,
        )}
    </>
  );
}

/** Nút "…" mở menu thao tác của một hàng bảng. */
export function RowActions({ items, label }: { items: MenuItem[]; label?: string }) {
  const labels = useLabels();
  return <Menu label={label ?? labels.rowActions} items={items} />;
}
