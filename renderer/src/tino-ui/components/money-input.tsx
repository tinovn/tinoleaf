// tino-ui 2.22.0 (44093aa). Không sửa tay: chạy sync
import {
  useLayoutEffect,
  useRef,
  useState,
  type InputHTMLAttributes,
  type Ref,
} from "react";
import { cx, fieldBox } from "./utils";

export type MoneyCurrency = "VND";

const CURRENCY_SYMBOL: Record<MoneyCurrency, string> = {
  VND: "₫",
};

const MAX_DIGITS = 15;

/** Tách chuỗi người dùng gõ/dán (VD `"390.000"`, `"390000"`, `"390.000 ₫"`) thành số nguyên đồng hoặc `null`. */
export function parseMoney(raw: string): number | null {
  const digits = raw
    .replace(/\D/g, "")
    .replace(/^0+(?=\d)/, "")
    .slice(0, MAX_DIGITS);
  return digits === "" ? null : Number(digits);
}

/** Định dạng số nguyên đồng theo ngôn ngữ (mặc định `"vi-VN"` → `"390.000"`, `"en-US"` → `"390,000"`). */
export function formatMoney(value: number | null, locale = "vi-VN"): string {
  if (value === null || !Number.isFinite(value)) return "";
  const clamped = Math.max(0, Math.trunc(value));
  const digits = String(clamped).slice(0, MAX_DIGITS);
  return new Intl.NumberFormat(locale, { maximumFractionDigits: 0 }).format(Number(digits));
}

function countDigits(text: string): number {
  let count = 0;
  for (let i = 0; i < text.length; i += 1) {
    const ch = text.charCodeAt(i);
    if (ch >= 48 && ch <= 57) count += 1;
  }
  return count;
}

/** Tính lại vị trí con trỏ trong chuỗi đã chèn dấu phân cách sao cho giữ nguyên số chữ số phía sau con trỏ. */
export function caretIndexForDigitsAfter(formatted: string, digitsAfter: number): number {
  if (digitsAfter <= 0) return formatted.length;
  let seen = 0;
  for (let i = formatted.length - 1; i >= 0; i -= 1) {
    const ch = formatted.charCodeAt(i);
    if (ch >= 48 && ch <= 57) {
      seen += 1;
      if (seen === digitsAfter) return i;
    }
  }
  return 0;
}

function assignRef<T>(ref: Ref<T> | undefined, node: T | null) {
  if (typeof ref === "function") ref(node);
  else if (ref && typeof ref === "object") (ref as { current: T | null }).current = node;
}

export type MoneyInputProps = {
  /** Giá trị số nguyên đồng (VD `390000`), hoặc `null` khi ô trống. */
  value: number | null;
  /** Gọi khi giá trị đổi: số nguyên không âm, hoặc `null` khi xoá hết. */
  onChange: (value: number | null) => void;
  /** Loại tiền tệ (mặc định `"VND"`, hiển thị ký hiệu `"₫"`). */
  currency?: MoneyCurrency;
  /** Ngôn ngữ định dạng dấu phân cách nghìn (mặc định `"vi-VN"`). */
  locale?: string;
  /** Trạng thái lỗi (viền `ring-bad-dot` và `aria-invalid="true"`). */
  invalid?: boolean;
  ref?: Ref<HTMLInputElement>;
} & Omit<InputHTMLAttributes<HTMLInputElement>, "value" | "defaultValue" | "onChange" | "type" | "inputMode">;

/** (2.12.0) Ô nhập tiền cao 42 px bo tile: hiện phân cách nghìn kèm `₫` khi gõ, trả số nguyên đồng, an toàn với bộ gõ IME tiếng Việt. */
export function MoneyInput({
  value,
  onChange,
  currency = "VND",
  locale = "vi-VN",
  invalid,
  disabled,
  className,
  autoComplete = "off",
  onCompositionStart,
  onCompositionEnd,
  onKeyDown,
  "aria-invalid": ariaInvalid,
  ref,
  ...rest
}: MoneyInputProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const composingRef = useRef(false);
  const pendingCaretRef = useRef<number | null>(null);
  const [draft, setDraft] = useState<string | null>(null);
  const [caretTick, setCaretTick] = useState(0);

  const formatted = formatMoney(value, locale);
  const shown = draft ?? formatted;
  const resolvedInvalid = ariaInvalid ?? (invalid ? true : undefined);
  const isInvalid =
    Boolean(invalid) || (ariaInvalid !== undefined && ariaInvalid !== false && ariaInvalid !== "false");

  useLayoutEffect(() => {
    const pos = pendingCaretRef.current;
    const el = inputRef.current;
    if (pos === null || !el) return;
    pendingCaretRef.current = null;
    if (document.activeElement === el) {
      const clamped = Math.min(pos, el.value.length);
      el.setSelectionRange(clamped, clamped);
    }
  }, [shown, caretTick]);

  const commit = (raw: string, digitsAfter: number) => {
    const next = parseMoney(raw);
    const nextFormatted = formatMoney(next, locale);
    pendingCaretRef.current = caretIndexForDigitsAfter(nextFormatted, digitsAfter);
    setCaretTick((n) => n + 1);
    if (next !== value) onChange(next);
  };

  return (
    <span
      onMouseDown={(e) => {
        if (e.target !== inputRef.current && !disabled) {
          e.preventDefault();
          inputRef.current?.focus();
        }
      }}
      className={cx(
        "flex h-[42px] w-full min-w-0 items-center gap-2 px-3.5",
        fieldBox({ within: true, invalid: isInvalid }),
        className,
      )}
    >
      <input
        {...rest}
        ref={(node) => {
          inputRef.current = node;
          assignRef(ref, node);
        }}
        type="text"
        inputMode="numeric"
        autoComplete={autoComplete}
        disabled={disabled}
        aria-invalid={resolvedInvalid}
        value={shown}
        onCompositionStart={(e) => {
          composingRef.current = true;
          setDraft(e.currentTarget.value);
          onCompositionStart?.(e);
        }}
        onCompositionEnd={(e) => {
          composingRef.current = false;
          const raw = e.currentTarget.value;
          const caret = e.currentTarget.selectionStart;
          const digitsAfter = caret === null ? 0 : countDigits(raw.slice(caret));
          setDraft(null);
          commit(raw, digitsAfter);
          onCompositionEnd?.(e);
        }}
        onChange={(e) => {
          const raw = e.target.value;
          const nativeIsComposing = Boolean((e.nativeEvent as InputEvent | undefined)?.isComposing);
          if (composingRef.current || nativeIsComposing) {
            setDraft(raw);
            return;
          }
          const caret = e.target.selectionStart;
          const digitsAfter = caret === null ? 0 : countDigits(raw.slice(caret));
          commit(raw, digitsAfter);
        }}
        onKeyDown={(e) => {
          onKeyDown?.(e);
          if (e.defaultPrevented || composingRef.current || e.nativeEvent.isComposing) return;
          const el = e.currentTarget;
          const start = el.selectionStart;
          const end = el.selectionEnd;
          if (start === null || end === null || start !== end) return;
          const text = el.value;
          if (e.key === "Backspace" && start > 1 && /\D/.test(text[start - 1] ?? "")) {
            let idx = start - 1;
            while (idx > 0 && /\D/.test(text[idx - 1] ?? "")) idx -= 1;
            if (idx > 0) {
              e.preventDefault();
              commit(text.slice(0, idx - 1) + text.slice(start), countDigits(text.slice(start)));
            }
          } else if (e.key === "Delete" && start < text.length - 1 && /\D/.test(text[start] ?? "")) {
            let idx = start;
            while (idx < text.length && /\D/.test(text[idx] ?? "")) idx += 1;
            if (idx < text.length) {
              e.preventDefault();
              commit(text.slice(0, start) + text.slice(idx + 1), countDigits(text.slice(idx + 1)));
            }
          }
        }}
        className="h-[38px] min-w-0 flex-1 border-0 bg-transparent text-right text-sm tabular-nums placeholder:text-ink-3 focus:outline-hidden disabled:cursor-not-allowed"
      />
      <span aria-hidden="true" className="shrink-0 text-[13px] text-ink-3 select-none">
        {CURRENCY_SYMBOL[currency]}
      </span>
    </span>
  );
}
