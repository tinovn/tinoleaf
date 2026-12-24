// tino-ui 2.24.2 (f5162ce). Không sửa tay: chạy sync
import { Check, Copy } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useLabels } from "../context/tino-ui-provider";
import { Button } from "./button";
import { Card } from "./card";
import { cx, FOCUS_RING } from "./utils";

export interface CodeBlockProps {
  /** Tiêu đề khối (không bắt buộc khi `bare=true`). */
  title?: string;
  code: string;
  note?: string;
  /** (2.12.0) Vẽ thẳng khối mã nền mực không bọc thẻ `Card` bên ngoài (dùng cho tài liệu, trang giới thiệu). */
  bare?: boolean;
  /** (2.12.0) Tên tệp hiển thị ở đầu khối mã (VD `"src/resources/product.rs"`). */
  file?: string;
  /** (2.12.0) Nhãn ngôn ngữ hiển thị ở đầu khối mã (VD `"rust"`, `"bash"`). */
  lang?: string;
  className?: string;
}

/** Khối mã nền mực kèm nút sao chép; hỗ trợ chế độ trần `bare` với tên tệp `file` và ngôn ngữ `lang`. */
export function CodeBlock({ title, code, note, bare = false, file, lang, className }: CodeBlockProps) {
  const labels = useLabels();
  const [done, setDone] = useState(false);
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);

  const onCopy = () => {
    void navigator.clipboard?.writeText(code)?.catch(() => undefined);
    setDone(true);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setDone(false), 1400);
  };

  const copyIcon = done ? (
    <Check aria-hidden="true" className="size-[15px]" strokeWidth={2} />
  ) : (
    <Copy aria-hidden="true" className="size-[15px]" strokeWidth={2} />
  );
  const copyText = done ? labels.copied : labels.copy;

  if (bare) {
    const headerTitle = file ?? title;
    return (
      <figure
        className={cx(
          "min-w-0 overflow-hidden rounded-card bg-adm text-code-ink [--color-focus:var(--color-code-ink)]",
          className,
        )}
      >
        <figcaption className="flex min-h-12 items-center gap-3 border-b border-adm-line py-2 pr-2.5 pl-4">
          <span className="min-w-0 flex-1 truncate font-mono text-[12.5px] text-adm-text">{headerTitle ?? ""}</span>
          {lang && (
            <span className="shrink-0 font-mono text-[11.5px] font-semibold tracking-[0.06em] text-adm-text uppercase">
              {lang}
            </span>
          )}
          <button
            type="button"
            onClick={onCopy}
            className={cx(
              "inline-flex h-8 shrink-0 cursor-pointer items-center gap-1.5 rounded-ctl bg-adm-hover px-3 text-[13px] font-semibold whitespace-nowrap text-adm-text ring-1 ring-adm-line ring-inset transition-colors hover:text-white",
              FOCUS_RING,
            )}
          >
            {copyIcon}
            {copyText}
          </button>
        </figcaption>
        <pre className="px-4 py-3.5 font-mono text-[13px] leading-[1.7] break-words whitespace-pre-wrap">
          <code>{code}</code>
        </pre>
        {note && <p className="border-t border-adm-line px-4 py-2.5 text-[13px] text-adm-text">{note}</p>}
      </figure>
    );
  }

  const hasMeta = Boolean(file || lang);

  return (
    <Card
      title={title}
      className={className}
      action={
        <Button kind="secondary" size="sm" icon={copyIcon} onClick={onCopy}>
          {copyText}
        </Button>
      }
    >
      {hasMeta ? (
        <div className="overflow-hidden rounded-[14px] bg-adm text-code-ink">
          <div className="flex items-center gap-3 border-b border-adm-line px-4 py-2">
            <span className="min-w-0 flex-1 truncate font-mono text-[12px] text-adm-text">{file ?? ""}</span>
            {lang && (
              <span className="shrink-0 font-mono text-[11px] font-semibold tracking-[0.06em] text-adm-text uppercase">
                {lang}
              </span>
            )}
          </div>
          <pre className="px-4 py-3.5 font-mono text-[12.5px] leading-[1.7] break-words whitespace-pre-wrap">
            <code>{code}</code>
          </pre>
        </div>
      ) : (
        <pre className="rounded-[14px] bg-adm px-4 py-3.5 font-mono text-[12.5px] leading-[1.7] break-all whitespace-pre-wrap text-code-ink">
          {code}
        </pre>
      )}
      {note && <p className="mt-2.5 text-[13px] text-ink-3">{note}</p>}
    </Card>
  );
}
