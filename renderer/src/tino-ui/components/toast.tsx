// tino-ui 2.12.0 (b5a9cca). Không sửa tay: chạy sync
// Thông báo ngắn ở góc dưới phải. <ToastProvider> bọc app một lần; useToast() trả hàm toast({ … }).
// Hàng đợi: hiện tối đa 3, cái mới ở dưới; tự ẩn sau `duration` (mặc định 5 giây, 0 là không tự ẩn).
// Vùng aria-live="polite" đọc thông báo thường; tone "bad" đọc ngay (role="alert").
// 2.2.0: rê chuột hoặc focus vào thông báo thì tạm dừng tự ẩn (WCAG 2.2.1); `action` nhận { label, onClick }.
import { X } from "lucide-react";
import { createContext, isValidElement, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useLabels } from "../context/tino-ui-provider";
import { DuoIcon, type DuoIconName } from "../icons/duo-icon";
import { cx, FOCUS_RING, type Tone } from "./utils";

export interface ToastInput {
  title: ReactNode;
  text?: ReactNode;
  tone?: Tone;
  /** Mili giây; 0 là không tự ẩn. */
  duration?: number;
  /** Một nút (VD "Hoàn tác"): phần tử tự dựng, hoặc { label, onClick } (bấm thì chạy rồi đóng thông báo). */
  action?: ReactNode | ToastAction;
}
export interface ToastAction {
  label: string;
  onClick: () => void;
}

const isAction = (a: ToastInput["action"]): a is ToastAction =>
  typeof a === "object" && a !== null && !isValidElement(a) && "onClick" in a && "label" in a;
interface ToastItem extends ToastInput {
  id: number;
}

const ToastContext = createContext<((t: ToastInput) => void) | null>(null);

const ICON: Record<Tone, [DuoIconName, string]> = {
  ok: ["check", "text-ok"],
  warn: ["warning", "text-warn"],
  bad: ["warning", "text-bad"],
  info: ["bell", "text-info"],
  off: ["bell", "text-off"],
};

export function useToast(): (t: ToastInput) => void {
  const push = useContext(ToastContext);
  if (!push) throw new Error("useToast cần <ToastProvider> bọc ngoài");
  return push;
}

function ToastView({ item, onClose }: { item: ToastItem; onClose: (id: number) => void }) {
  const labels = useLabels();
  const tone = item.tone ?? "ok";
  const [icon, color] = ICON[tone];
  // Đang rê chuột hoặc focus bên trong: không tự ẩn; rời ra thì đếm lại từ đầu.
  const [held, setHeld] = useState(false);
  useEffect(() => {
    const ms = item.duration ?? 5000;
    if (!ms || held) return;
    const timer = window.setTimeout(() => onClose(item.id), ms);
    return () => window.clearTimeout(timer);
  }, [item.id, item.duration, onClose, held]);
  const action = item.action;
  return (
    <div
      onPointerEnter={() => setHeld(true)}
      onPointerLeave={() => setHeld(false)}
      onFocus={() => setHeld(true)}
      onBlur={(e) => !e.currentTarget.contains(e.relatedTarget as Node | null) && setHeld(false)}
      role={tone === "bad" ? "alert" : "status"}
      className="pointer-events-auto flex w-[min(380px,calc(100vw-32px))] items-start gap-3 rounded-2xl bg-panel p-3.5 pr-2.5 text-ink shadow-pop"
    >
      <DuoIcon name={icon} className={cx("mt-px size-5 shrink-0", color)} />
      <div className="min-w-0 flex-1">
        <p className="text-sm font-semibold">{item.title}</p>
        {item.text && <p className="mt-0.5 text-[13px] text-ink-3">{item.text}</p>}
        {isAction(action) ? (
          <button
            type="button"
            onClick={() => {
              action.onClick();
              onClose(item.id);
            }}
            className={cx("mt-1.5 text-[13px] font-semibold text-brand-ink hover:text-ink", FOCUS_RING)}
          >
            {action.label}
          </button>
        ) : (
          action && <div className="mt-2">{action}</div>
        )}
      </div>
      <button
        type="button"
        aria-label={labels.close}
        onClick={() => onClose(item.id)}
        className={cx("grid size-7 shrink-0 place-items-center rounded-full text-ink-3 hover:bg-panel-3 hover:text-ink", FOCUS_RING)}
      >
        <X className="size-4" strokeWidth={2} />
      </button>
    </div>
  );
}

export function ToastProvider({ children, max = 3 }: { children: ReactNode; max?: number }) {
  const labels = useLabels();
  const [items, setItems] = useState<ToastItem[]>([]);
  const next = useRef(1);
  const close = useCallback((id: number) => setItems((list) => list.filter((t) => t.id !== id)), []);
  const push = useCallback(
    (t: ToastInput) => {
      const id = next.current++;
      setItems((list) => [...list, { ...t, id }].slice(-max));
    },
    [max],
  );
  const value = useMemo(() => push, [push]);
  return (
    <ToastContext.Provider value={value}>
      {children}
      <section
        aria-label={labels.notifications}
        aria-live="polite"
        className="pointer-events-none fixed right-4 bottom-4 z-100 flex flex-col items-end gap-2.5"
      >
        {items.map((t) => (
          <ToastView key={t.id} item={t} onClose={close} />
        ))}
      </section>
    </ToastContext.Provider>
  );
}
