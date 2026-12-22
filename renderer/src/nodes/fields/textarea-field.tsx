// `textarea` field: full-width Textarea in FieldShell with live Unicode code-point counter when `max_length` is set
// (unless `no_character_count` is true). Does not set hard HTML `maxlength` truncation so pasted text can be edited.
import { Textarea, cx } from "../../tino-ui";
import type { TextareaField as Node } from "../../schema";
import { controlProps, type FieldProps } from "./field-props";
import { FieldShell } from "./field-shell";

export function TextareaField({ field, value, onChange, onBlur, error, ids }: FieldProps<Node>) {
  const textValue = value === null ? "" : String(value);
  const maxLength = field.max_length;
  const showCounter = maxLength !== undefined && !field.no_character_count;
  const charCount = showCounter ? [...textValue].length : 0;
  const overLimit = showCounter && maxLength !== undefined && charCount > maxLength;

  return (
    <FieldShell
      field={field}
      ids={ids}
      error={error}
      action={
        showCounter ? (
          <span
            aria-live="polite"
            className={cx("text-xs tabular-nums", overLimit ? "font-medium text-bad" : "text-ink-3")}
          >
            {charCount} / {maxLength}
          </span>
        ) : undefined
      }
    >
      <Textarea
        {...controlProps(field, ids, error)}
        rows={field.rows ?? 4}
        placeholder={field.placeholder}
        invalid={Boolean(error) || overLimit}
        value={textValue}
        onChange={(e) => onChange(e.target.value === "" ? null : e.target.value)}
        onBlur={onBlur}
      />
    </FieldShell>
  );
}
