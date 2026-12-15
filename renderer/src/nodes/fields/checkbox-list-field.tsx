// `checkbox_list` field: multi-choice checklist using Tino UI `Checkbox` in 1-3 responsive columns, with optional
// "Select all / Deselect all" toggle and Arrow/Home/End keyboard focus navigation.
import { useRef, type FocusEvent, type KeyboardEvent } from "react";
import { Checkbox, cx, FOCUS_RING } from "../../tino-ui";
import type { CheckboxListField as CheckboxListFieldNode } from "../../schema";
import type { FieldProps } from "./field-props";
import { FieldShell } from "./field-shell";

const GRID_COLUMNS: Record<1 | 2 | 3, string> = {
  1: "grid-cols-1",
  2: "grid-cols-1 sm:grid-cols-2",
  3: "grid-cols-1 sm:grid-cols-2 lg:grid-cols-3",
};

export function CheckboxListField({ field, value, onChange, onBlur, error, ids, ctx }: FieldProps<CheckboxListFieldNode>) {
  const groupRef = useRef<HTMLDivElement>(null);
  const selected = new Set(value);
  const allSelected = field.options.length > 0 && field.options.every((opt) => selected.has(opt.value));
  const describedBy = [field.hint ? ids.hint : null, error ? ids.error : null].filter(Boolean).join(" ") || undefined;
  const cols = field.columns ?? 1;

  const toggle = (optValue: string, checked: boolean) => {
    if (field.disabled) return;
    if (checked) {
      if (selected.has(optValue)) return;
      onChange([...value, optValue]);
    } else {
      onChange(value.filter((item) => item !== optValue));
    }
  };

  const toggleAll = () => {
    if (field.disabled) return;
    onChange(allSelected ? [] : field.options.map((opt) => opt.value));
  };

  const handleGroupBlur = (e: FocusEvent<HTMLDivElement>) => {
    if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
      onBlur();
    }
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (field.disabled) return;
    const inputs = Array.from(groupRef.current?.querySelectorAll<HTMLInputElement>('input[type="checkbox"]:not(:disabled)') ?? []);
    const idx = inputs.indexOf(e.target as HTMLInputElement);
    if (idx < 0 || inputs.length === 0) return;
    let next = -1;
    if (e.key === "ArrowDown" || e.key === "ArrowRight") next = (idx + 1) % inputs.length;
    else if (e.key === "ArrowUp" || e.key === "ArrowLeft") next = (idx - 1 + inputs.length) % inputs.length;
    else if (e.key === "Home") next = 0;
    else if (e.key === "End") next = inputs.length - 1;
    if (next < 0) return;
    e.preventDefault();
    inputs[next]?.focus();
  };

  return (
    <FieldShell field={field} ids={ids} error={error}>
      <div
        ref={groupRef}
        id={ids.control}
        onBlur={handleGroupBlur}
        onKeyDown={handleKeyDown}
        className={cx("flex flex-col gap-2", error && "rounded-tile p-2 ring-1 ring-bad-dot")}
      >
        {field.bulk_toggleable && (
          <button
            type="button"
            disabled={field.disabled}
            onClick={toggleAll}
            className={cx(
              "self-start rounded-lg px-2 py-1 text-[13px] font-semibold text-brand-ink transition-colors hover:bg-brand-50 disabled:cursor-not-allowed disabled:opacity-50",
              FOCUS_RING,
            )}
          >
            {allSelected ? ctx.text.deselectAll : ctx.text.selectAll}
          </button>
        )}
        <div className={cx("grid gap-x-5 gap-y-2", GRID_COLUMNS[cols])}>
          {field.options.map((opt) => (
            <Checkbox
              key={opt.value}
              checked={selected.has(opt.value)}
              disabled={field.disabled}
              label={opt.label}
              description={opt.description}
              aria-invalid={Boolean(error) || undefined}
              aria-describedby={describedBy}
              onChange={(checked) => toggle(opt.value, checked)}
              className={cx(
                "flex min-h-9 w-full rounded-tile px-2 py-1.5 transition-colors",
                !field.disabled && "hover:bg-panel-2",
              )}
            />
          ))}
        </div>
      </div>
    </FieldShell>
  );
}
