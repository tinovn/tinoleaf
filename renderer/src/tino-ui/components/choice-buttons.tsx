// tino-ui 2.24.0 (703b729). Không sửa tay: chạy sync
// Cụm nút chọn một giá trị cho biểu mẫu (2.23.0): role="radiogroup" / role="radio", một điểm dừng Tab,
// mũi tên bốn chiều vòng quanh, Home/End bỏ qua mục khoá, cao 42 px cùng token với TextInput, tự xuống dòng,
// nhận biết trạng thái chọn không chỉ dựa vào màu (dấu chọn + viền đậm + chữ đậm).
import { Check } from "lucide-react";
import { useRef, type KeyboardEvent, type ReactNode } from "react";
import { cx, FOCUS_RING, type Tone } from "./utils";

export interface ChoiceButtonOption {
  value: string;
  label: string;
  icon?: ReactNode;
  tone?: Tone;
  hint?: string;
  disabled?: boolean;
}

export interface ChoiceButtonsProps {
  value: string | null;
  options: ChoiceButtonOption[];
  onChange: (value: string) => void;
  /** `aria-label` khi không dùng `labelledBy`. */
  label?: string;
  labelledBy?: string;
  describedBy?: string;
  id?: string;
  invalid?: boolean;
  disabled?: boolean;
  className?: string;
}

const SELECTED_TONE: Record<Tone, string> = {
  ok: "bg-ok-bg text-ok ring-[1.5px] ring-ok",
  warn: "bg-warn-bg text-warn ring-[1.5px] ring-warn",
  bad: "bg-bad-bg text-bad ring-[1.5px] ring-bad",
  info: "bg-info-bg text-info ring-[1.5px] ring-info",
  off: "bg-off-bg text-ink ring-[1.5px] ring-line-strong",
};

/** Cụm nút chọn một giá trị trong biểu mẫu (trạng thái đơn, mức ưu tiên…), hỗ trợ đầy đủ bàn phím radiogroup. */
export function ChoiceButtons({
  value,
  options,
  onChange,
  label,
  labelledBy,
  describedBy,
  id,
  invalid,
  disabled,
  className,
}: ChoiceButtonsProps) {
  const refs = useRef<Array<HTMLButtonElement | null>>([]);

  const enabledIndices: number[] = [];
  if (!disabled) {
    for (let i = 0; i < options.length; i++) {
      if (!options[i]?.disabled) enabledIndices.push(i);
    }
  }

  const selectedEnabledIdx =
    value !== null && !disabled
      ? options.findIndex((o) => o.value === value && !o.disabled)
      : -1;
  const tabStopIdx = selectedEnabledIdx >= 0 ? selectedEnabledIdx : (enabledIndices[0] ?? -1);

  const onKeyDown = (e: KeyboardEvent<HTMLButtonElement>, currentIdx: number) => {
    if (disabled || enabledIndices.length === 0) return;

    let targetIdx = -1;
    const pos = enabledIndices.indexOf(currentIdx);

    if (e.key === "ArrowRight" || e.key === "ArrowDown") {
      targetIdx = enabledIndices[(pos + 1) % enabledIndices.length] ?? -1;
    } else if (e.key === "ArrowLeft" || e.key === "ArrowUp") {
      targetIdx = enabledIndices[(pos - 1 + enabledIndices.length) % enabledIndices.length] ?? -1;
    } else if (e.key === "Home") {
      targetIdx = enabledIndices[0] ?? -1;
    } else if (e.key === "End") {
      targetIdx = enabledIndices[enabledIndices.length - 1] ?? -1;
    }

    if (targetIdx < 0) return;
    const target = options[targetIdx];
    if (!target) return;
    e.preventDefault();
    onChange(target.value);
    refs.current[targetIdx]?.focus();
  };

  return (
    <div
      id={id}
      role="radiogroup"
      aria-label={labelledBy ? undefined : label}
      aria-labelledby={labelledBy}
      aria-describedby={describedBy}
      aria-invalid={invalid || undefined}
      aria-disabled={disabled || undefined}
      className={cx("flex max-w-full flex-wrap items-stretch gap-2", className)}
    >
      {options.map((opt, idx) => {
        const selected = value !== null && opt.value === value;
        const optDisabled = Boolean(disabled || opt.disabled);

        const stateCls = optDisabled
          ? selected
            ? "cursor-not-allowed bg-panel-2 text-ink-3 ring-[1.5px] ring-line-strong"
            : "cursor-not-allowed bg-panel-2 text-ink-3 ring-1 ring-line"
          : selected
            ? cx(
                opt.tone ? SELECTED_TONE[opt.tone] : "bg-brand-50 text-ink ring-[1.5px] ring-brand-ink",
                invalid && "ring-bad-dot!",
              )
            : invalid
              ? "cursor-pointer bg-panel text-ink-2 ring-[1.5px] ring-bad-dot hover:text-ink"
              : "cursor-pointer bg-panel text-ink-2 ring-1 ring-line-2 hover:text-ink hover:ring-ink-4";

        return (
          <button
            key={opt.value}
            ref={(el) => {
              refs.current[idx] = el;
            }}
            type="button"
            role="radio"
            aria-checked={selected}
            disabled={optDisabled}
            tabIndex={idx === tabStopIdx ? 0 : -1}
            onClick={() => {
              if (!optDisabled) onChange(opt.value);
            }}
            onKeyDown={(e) => onKeyDown(e, idx)}
            className={cx(
              "inline-flex min-h-[42px] max-w-full min-w-0 flex-col justify-center rounded-tile px-3.5 py-2 text-left ring-inset transition-colors",
              FOCUS_RING,
              stateCls,
            )}
          >
            <span className="flex min-w-0 items-center gap-1.5">
              {selected && (
                <Check
                  aria-hidden="true"
                  className={cx("size-3.5 shrink-0", !optDisabled && !opt.tone && "text-brand-ink")}
                  strokeWidth={2.5}
                />
              )}
              {opt.icon && (
                <span aria-hidden="true" className="grid size-4 shrink-0 place-items-center [&>svg]:size-4">
                  {opt.icon}
                </span>
              )}
              <span className={cx("min-w-0 text-sm leading-snug", selected ? "font-semibold" : "font-medium")}>
                {opt.label}
              </span>
            </span>
            {opt.hint && (
              <span
                className={cx(
                  "mt-0.5 block min-w-0 text-xs leading-snug font-normal",
                  optDisabled ? "text-ink-3" : selected ? "text-ink-2" : "text-ink-3",
                )}
              >
                {opt.hint}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}
