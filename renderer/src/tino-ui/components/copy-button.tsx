// tino-ui 2.14.0 (273b2ce). Không sửa tay: chạy sync
import { Check, Copy } from "lucide-react";
import { useEffect, useRef, useState, type ButtonHTMLAttributes, type MouseEvent } from "react";
import { useLabels } from "../context/tino-ui-provider";
import { cx, FOCUS_RING } from "./utils";

export type CopyButtonProps = {
  text: string;
  label?: string;
} & Omit<ButtonHTMLAttributes<HTMLButtonElement>, "children">;

/** Nút tròn 32 sao chép văn bản vào clipboard, đổi sang dấu tích trong 2 giây. */
export function CopyButton({ text, label, className, onClick, ...rest }: CopyButtonProps) {
  const labels = useLabels();
  const [copied, setCopied] = useState(false);
  const timer = useRef<number | undefined>(undefined);

  useEffect(() => () => window.clearTimeout(timer.current), []);

  const handleClick = async (e: MouseEvent<HTMLButtonElement>) => {
    onClick?.(e);
    if (e.defaultPrevented || !navigator.clipboard?.writeText) return;
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard không khả dụng hoặc bị từ chối quyền.
    }
  };

  return (
    <button
      type="button"
      aria-label={copied ? labels.copied : (label ?? labels.copy)}
      onClick={(e) => void handleClick(e)}
      className={cx(
        "grid size-8 shrink-0 cursor-pointer place-items-center rounded-full bg-panel-2 text-ink-3 ring-1 ring-line ring-inset transition-colors hover:bg-panel-3 hover:text-ink disabled:opacity-40",
        FOCUS_RING,
        className,
      )}
      {...rest}
    >
      {copied ? (
        <Check aria-hidden="true" className="size-4 text-ok" strokeWidth={2} />
      ) : (
        <Copy aria-hidden="true" className="size-4" strokeWidth={2} />
      )}
    </button>
  );
}
