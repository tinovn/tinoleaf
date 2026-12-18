// tino-ui 2.19.2 (f208a83). Không sửa tay: chạy sync
// Ô mã xác thực N số (mặc định 6) của đăng nhập nhân viên 2 bước.
// - Gõ một số thì sang ô sau; dán cả mã (kể cả có khoảng trắng, gạch) thì điền hết.
// - Backspace ở ô rỗng thì lùi về ô trước và xoá; mũi tên trái/phải, Home/End chuyển ô.
// - Ô đầu có autocomplete="one-time-code" để trình duyệt và điện thoại tự điền mã từ SMS hay ứng dụng.
// - Mỗi ô có nhãn "Chữ số i trên N"; cả nhóm có nhãn chung.
// - Đủ N số thì gọi onComplete(code) một lần cho mỗi mã.
import { useEffect, useId, useRef, useState, type ClipboardEvent, type KeyboardEvent } from "react";
import { useLabels } from "../context/tino-ui-provider";
import { cx, fieldBox } from "./utils";

export interface OtpInputProps {
  length?: number;
  /** Giá trị có kiểm soát (chuỗi số). Bỏ trống thì ô tự giữ trạng thái. */
  value?: string;
  onChange?: (code: string) => void;
  onComplete?: (code: string) => void;
  disabled?: boolean;
  invalid?: boolean;
  autoFocus?: boolean;
  /** Nhãn nhóm; mặc định labels.otpGroup. */
  label?: string;
  className?: string;
}

const digitsOf = (text: string, max: number) => text.replace(/\D/g, "").slice(0, max);

export function OtpInput({
  length = 6,
  value,
  onChange,
  onComplete,
  disabled,
  invalid,
  autoFocus,
  label,
  className,
}: OtpInputProps) {
  const labels = useLabels();
  const groupId = useId();
  const [own, setOwn] = useState("");
  const code = digitsOf(value ?? own, length);
  const boxes = useRef<Array<HTMLInputElement | null>>([]);
  const lastDone = useRef<string | null>(null);

  useEffect(() => {
    if (code.length === length && lastDone.current !== code) {
      lastDone.current = code;
      onComplete?.(code);
    } else if (code.length < length) lastDone.current = null;
  }, [code, length, onComplete]);

  useEffect(() => {
    if (autoFocus) boxes.current[0]?.focus();
  }, [autoFocus]);

  const set = (next: string) => {
    const clean = digitsOf(next, length);
    if (value === undefined) setOwn(clean);
    onChange?.(clean);
  };
  const focus = (i: number) => {
    const box = boxes.current[Math.max(0, Math.min(length - 1, i))];
    box?.focus();
    box?.select();
  };
  /** Ghi `digits` bắt đầu từ ô `i` (không để trống ở giữa). */
  const write = (i: number, digits: string) => {
    const start = Math.min(i, code.length);
    const next = (code.slice(0, start) + digits + code.slice(start + digits.length)).slice(0, length);
    set(next);
    focus(start + digits.length);
  };

  const onKeyDown = (i: number, e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Backspace") {
      e.preventDefault();
      if (code[i] !== undefined) set(code.slice(0, i) + code.slice(i + 1));
      else if (i > 0) {
        set(code.slice(0, i - 1) + code.slice(i));
        focus(i - 1);
      }
    } else if (e.key === "ArrowLeft") {
      e.preventDefault();
      focus(i - 1);
    } else if (e.key === "ArrowRight") {
      e.preventDefault();
      focus(i + 1);
    } else if (e.key === "Home") {
      e.preventDefault();
      focus(0);
    } else if (e.key === "End") {
      e.preventDefault();
      focus(length - 1);
    }
  };
  const onPaste = (i: number, e: ClipboardEvent<HTMLInputElement>) => {
    e.preventDefault();
    const digits = digitsOf(e.clipboardData.getData("text"), length);
    if (digits) write(digits.length >= length ? 0 : i, digits);
  };

  return (
    <div role="group" aria-labelledby={groupId} className={cx("flex flex-col gap-2", className)}>
      <span id={groupId} className="sr-only">
        {label ?? labels.otpGroup}
      </span>
      <div className="grid gap-2" style={{ gridTemplateColumns: `repeat(${length}, minmax(0, 1fr))` }}>
        {Array.from({ length }, (_, i) => (
          <input
            key={i}
            ref={(el) => {
              boxes.current[i] = el;
            }}
            type="text"
            inputMode="numeric"
            pattern="[0-9]*"
            autoComplete={i === 0 ? "one-time-code" : "off"}
            maxLength={length}
            aria-label={labels.otpDigit(i + 1, length)}
            aria-invalid={invalid || undefined}
            disabled={disabled}
            value={code[i] ?? ""}
            onFocus={(e) => e.target.select()}
            onChange={(e) => {
              const digits = digitsOf(e.target.value, length);
              if (digits.length >= length) write(0, digits);
              else if (digits) write(i, digits.slice(-1));
            }}
            onKeyDown={(e) => onKeyDown(i, e)}
            onPaste={(e) => onPaste(i, e)}
            className={cx(
              "h-[58px] w-full min-w-0 border-0 text-center font-mono text-[22px] font-semibold tabular-nums focus:outline-hidden",
              fieldBox({ invalid }),
            )}
          />
        ))}
      </div>
    </div>
  );
}
