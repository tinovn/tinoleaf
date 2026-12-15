// `tags` field: free-text tags committed on Enter or comma (guarded for Vietnamese IME composition), removable pills
// with Backspace and close buttons, plus optional quick-pick `suggestions` rendered with Tino UI `ChipSelect`.
import { X } from "lucide-react";
import { useRef, useState, type ChangeEvent, type FocusEvent, type KeyboardEvent } from "react";
import { ChipSelect, cx, fieldBox, FOCUS_RING } from "../../tino-ui";
import type { TagsField as TagsFieldNode } from "../../schema";
import { controlProps, type FieldProps } from "./field-props";
import { FieldShell } from "./field-shell";

export function TagsField({ field, value, onChange, onBlur, error, ids, ctx }: FieldProps<TagsFieldNode>) {
  const [draft, setDraft] = useState("");
  const composingRef = useRef(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const appendTags = (pieces: string[]) => {
    const next = [...value];
    let changed = false;
    for (const raw of pieces) {
      const trimmed = raw.trim();
      if (!trimmed || next.includes(trimmed)) continue;
      next.push(trimmed);
      changed = true;
    }
    if (changed) onChange(next);
  };

  const commitDraft = () => {
    if (!draft.trim()) {
      setDraft("");
      return;
    }
    appendTags(draft.split(","));
    setDraft("");
  };

  const removeTag = (tag: string, refocus = false) => {
    if (field.disabled) return;
    onChange(value.filter((item) => item !== tag));
    if (refocus) inputRef.current?.focus();
  };

  const handleChange = (e: ChangeEvent<HTMLInputElement>) => {
    const next = e.target.value;
    const nativeComposing = "isComposing" in e.nativeEvent && Boolean((e.nativeEvent as InputEvent).isComposing);
    if (!composingRef.current && !nativeComposing && next.includes(",")) {
      const parts = next.split(",");
      const tail = parts.pop() ?? "";
      appendTags(parts);
      setDraft(tail);
      return;
    }
    setDraft(next);
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (field.disabled) return;
    if (composingRef.current || e.nativeEvent.isComposing || e.keyCode === 229) return;
    if (e.key === "Enter" || e.key === ",") {
      e.preventDefault();
      commitDraft();
      return;
    }
    if (e.key === "Backspace" && draft === "" && value.length > 0) {
      e.preventDefault();
      onChange(value.slice(0, -1));
    }
  };

  const handleContainerBlur = (e: FocusEvent<HTMLDivElement>) => {
    if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
      if (!composingRef.current && draft.trim()) {
        commitDraft();
      }
      onBlur();
    }
  };

  const suggestions = field.suggestions ?? [];

  return (
    <FieldShell field={field} ids={ids} error={error}>
      <div className="flex flex-col gap-2" onBlur={handleContainerBlur}>
        <div
          onClick={(e) => {
            if (e.target === e.currentTarget && !field.disabled) {
              inputRef.current?.focus();
            }
          }}
          className={cx(
            "flex min-h-[42px] w-full min-w-0 flex-wrap items-center gap-1.5 px-2.5 py-1.5",
            fieldBox({ within: true, invalid: Boolean(error) }),
          )}
        >
          {value.map((tag) => (
            <span
              key={tag}
              className={cx(
                "inline-flex h-7 max-w-full items-center gap-1 rounded-full bg-panel-3 pl-2.5 text-[13px] font-medium text-ink",
                field.disabled ? "pr-2.5" : "pr-1",
              )}
            >
              <span className="truncate">{tag}</span>
              {!field.disabled && (
                <button
                  type="button"
                  aria-label={ctx.text.removeItem(tag)}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => removeTag(tag, true)}
                  className={cx(
                    "grid size-5 shrink-0 place-items-center rounded-full text-ink-3 transition-colors hover:bg-panel hover:text-ink",
                    FOCUS_RING,
                  )}
                >
                  <X aria-hidden="true" className="size-3.5" strokeWidth={2.2} />
                </button>
              )}
            </span>
          ))}
          <input
            ref={inputRef}
            {...controlProps(field, ids, error)}
            type="text"
            autoComplete="off"
            aria-invalid={Boolean(error) || undefined}
            value={draft}
            placeholder={value.length === 0 ? (field.placeholder ?? ctx.text.tagsPlaceholder) : undefined}
            onCompositionStart={() => {
              composingRef.current = true;
            }}
            onCompositionEnd={() => {
              composingRef.current = false;
            }}
            onChange={handleChange}
            onKeyDown={handleKeyDown}
            className="h-7 min-w-[120px] flex-1 border-0 bg-transparent px-1 text-sm text-ink placeholder:text-ink-3 focus:outline-hidden disabled:cursor-not-allowed"
          />
        </div>
        {suggestions.length > 0 &&
          (field.disabled ? (
            <div role="group" aria-label={field.label} className="flex flex-wrap gap-1.5">
              {suggestions.map((item) => {
                const on = value.includes(item);
                return (
                  <button
                    key={item}
                    type="button"
                    disabled
                    aria-pressed={on}
                    className={cx(
                      "h-8 cursor-not-allowed rounded-full px-3 text-[13px] whitespace-nowrap opacity-60",
                      on
                        ? "bg-selected font-semibold text-on-selected"
                        : "bg-panel-2 font-medium text-ink-3 ring-1 ring-line ring-inset",
                    )}
                  >
                    {item}
                  </button>
                );
              })}
            </div>
          ) : (
            <ChipSelect
              label={field.label}
              value={value}
              options={suggestions}
              onChange={(next) => {
                onChange(next);
              }}
            />
          ))}
      </div>
    </FieldShell>
  );
}
