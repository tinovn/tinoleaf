// tino-ui 2.11.3 (424e9ec). Không sửa tay: chạy sync
import { Check, Copy } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useLabels } from "../context/tino-ui-provider";
import { Button } from "./button";
import { Card } from "./card";

export interface CodeBlockProps {
  title: string;
  code: string;
  note?: string;
  className?: string;
}

/** Khối mã nền mực kèm nút sao chép. */
export function CodeBlock({ title, code, note, className }: CodeBlockProps) {
  const labels = useLabels();
  const [done, setDone] = useState(false);
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);

  const onCopy = () => {
    void navigator.clipboard?.writeText(code);
    setDone(true);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setDone(false), 1400);
  };

  return (
    <Card
      title={title}
      className={className}
      action={
        <Button
          kind="secondary"
          size="sm"
          icon={
            done ? (
              <Check aria-hidden="true" className="size-[15px]" strokeWidth={2} />
            ) : (
              <Copy aria-hidden="true" className="size-[15px]" strokeWidth={2} />
            )
          }
          onClick={onCopy}
        >
          {done ? labels.copied : labels.copy}
        </Button>
      }
    >
      <pre className="rounded-[14px] bg-adm px-4 py-3.5 font-mono text-[12.5px] leading-[1.7] break-all whitespace-pre-wrap text-code-ink">
        {code}
      </pre>
      {note && <p className="mt-2.5 text-[13px] text-ink-3">{note}</p>}
    </Card>
  );
}
