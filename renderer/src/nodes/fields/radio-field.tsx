// `radio` field: draws Tino UI `RadioCards` when `cards: true`, or an accessible vertical radiogroup (items >= 36 px)
// with optional descriptions and Arrow/Home/End/Space keyboard navigation.
import { useRef, type FocusEvent, type KeyboardEvent } from "react";
import { cx, FOCUS_RING, RadioCards } from "../../tino-ui";
import type { RadioField as RadioFieldNode } from "../../schema";
import type { FieldProps } from "./field-props";
import { FieldShell } from "./field-shell";

export function RadioField({ field, value, onChange, onBlur, error, ids }: FieldProps<RadioFieldNode>) {
  const groupRef = useRef<HTMLDivElement>(null);
  const current = value === null ? null : String(value);
  const selectedIdx = field.options.findIndex((o) => o.value === current);
  const describedBy = [field.hint ? ids.hint : null, error ? ids.error : null].filter(Boolean).join(" ") || undefined;

  const selectAt = (index: number) => {
    if (field.disabled) return;
    const target = field.options[index];
    if (!target) return;
    onChange(target.value);
  };

  const moveByKey = (e: KeyboardEvent<HTMLElement>, fromIndex: number) => {
    if (field.disabled) return;
    const len = field.options.length;
    if (len === 0) return;
    let next = -1;
    if (e.key === "ArrowDown" || e.key === "ArrowRight") next = (fromIndex + 1) % len;
    else if (e.key === "ArrowUp" || e.key === "ArrowLeft") next = (fromIndex - 1 + len) % len;
    else if (e.key === "Home") next = 0;
    else if (e.key === "End") next = len - 1;
    if (next < 0) return;
    e.preventDefault();
    selectAt(next);
    const radios = groupRef.current?.querySelectorAll<HTMLButtonElement>('[role="radio"]');
    radios?.[next]?.focus();
  };

  const handleGroupBlur = (e: FocusEvent<HTMLDivElement>) => {
    if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
      onBlur();
    }
  };

  if (field.cards) {
    const cardOptions: Array<[string, string?]> = field.options.map((o) => [o.label, o.description]);
    return (
      <FieldShell field={field} ids={ids} error={error}>
        {field.disabled ? (
          <div
            ref={groupRef}
            id={ids.control}
            role="radiogroup"
            aria-label={field.label}
            aria-required={field.required || undefined}
            aria-invalid={Boolean(error) || undefined}
            aria-describedby={describedBy}
            onBlur={handleGroupBlur}
            className="grid grid-cols-[repeat(auto-fit,minmax(170px,1fr))] gap-2.5"
          >
            {field.options.map((opt, i) => {
              const checked = i === selectedIdx;
              return (
                <button
                  key={opt.value}
                  type="button"
                  role="radio"
                  aria-checked={checked}
                  disabled
                  className={cx(
                    "flex cursor-not-allowed flex-col gap-[3px] rounded-xl px-3.5 py-3 text-left opacity-60 ring-inset",
                    checked ? "bg-brand-50 ring-[1.5px] ring-brand-ink" : "bg-panel-2 ring-1 ring-line",
                  )}
                >
                  <b className="flex items-center gap-2 text-sm font-semibold text-ink">
                    <i
                      aria-hidden="true"
                      className={cx(
                        "size-4 shrink-0 rounded-full ring-inset",
                        checked ? "ring-[5px] ring-brand-ink" : "ring-[1.5px] ring-line-strong",
                      )}
                    />
                    {opt.label}
                  </b>
                  {opt.description && <small className="pl-6 text-[12.5px] leading-[1.45] text-ink-3">{opt.description}</small>}
                </button>
              );
            })}
          </div>
        ) : (
          <div
            ref={groupRef}
            id={ids.control}
            aria-describedby={describedBy}
            onBlur={handleGroupBlur}
            onKeyDown={(e) => {
              const radios = Array.from(groupRef.current?.querySelectorAll<HTMLButtonElement>('[role="radio"]') ?? []);
              const focusedIdx = radios.indexOf(e.target as HTMLButtonElement);
              if (focusedIdx >= 0) moveByKey(e, focusedIdx);
            }}
            className={cx(error && "rounded-xl p-1 ring-1 ring-bad-dot")}
          >
            <RadioCards
              label={field.label}
              value={selectedIdx}
              options={cardOptions}
              onChange={selectAt}
            />
          </div>
        )}
      </FieldShell>
    );
  }

  const focusIdx = selectedIdx >= 0 ? selectedIdx : 0;

  return (
    <FieldShell field={field} ids={ids} error={error}>
      <div
        ref={groupRef}
        id={ids.control}
        role="radiogroup"
        aria-label={field.label}
        aria-required={field.required || undefined}
        aria-invalid={Boolean(error) || undefined}
        aria-describedby={describedBy}
        onBlur={handleGroupBlur}
        className={cx("flex flex-col gap-1", error && "rounded-tile p-1 ring-1 ring-bad-dot")}
      >
        {field.options.map((opt, i) => {
          const checked = i === selectedIdx;
          return (
            <button
              key={opt.value}
              type="button"
              role="radio"
              aria-checked={checked}
              disabled={field.disabled}
              tabIndex={field.disabled ? undefined : i === focusIdx ? 0 : -1}
              onClick={() => selectAt(i)}
              onKeyDown={(e) => moveByKey(e, i)}
              className={cx(
                "flex min-h-9 w-full items-start gap-2.5 rounded-tile px-2.5 py-2 text-left transition-colors",
                FOCUS_RING,
                field.disabled ? "cursor-not-allowed opacity-60" : "cursor-pointer hover:bg-panel-2",
              )}
            >
              <i
                aria-hidden="true"
                className={cx(
                  "mt-0.5 size-4 shrink-0 rounded-full ring-inset",
                  checked ? "ring-[5px] ring-brand-ink" : "ring-[1.5px] ring-line-strong",
                )}
              />
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-medium text-ink">{opt.label}</span>
                {opt.description && (
                  <span className="mt-0.5 block text-[13px] leading-normal text-ink-3">{opt.description}</span>
                )}
              </span>
            </button>
          );
        })}
      </div>
    </FieldShell>
  );
}
