// `text` field: TextInput with `input` type (email, tel, url), `mono` for codes, `suffix` as the unit, `placeholder`,
// and an automatic Unicode code-point counter `{count} / {max_length}` when `max_length` is set (unless `no_character_count`).
// Pasted over-limit text is highlighted rather than silently truncated so users can edit it before saving.
import { TextInput, cx } from "../../tino-ui";
import type { TextField as TextFieldNode } from "../../schema";
import { controlProps, type FieldProps } from "./field-props";
import { FieldShell } from "./field-shell";

export function TextField({ field, value, onChange, onBlur, error, ids }: FieldProps<TextFieldNode>) {
  const defaultType =
    field.vn_format === "phone" || field.vn_format === "phone_with_landline" ? "tel" : "text";
  const inputMode = !field.input && field.vn_format === "cccd" ? "numeric" : undefined;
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
      <TextInput
        {...controlProps(field, ids, error)}
        type={field.input ?? defaultType}
        inputMode={inputMode}
        mono={field.mono}
        unit={field.suffix}
        invalid={Boolean(error) || overLimit}
        placeholder={field.placeholder}
        autoComplete="off"
        value={textValue}
        onChange={(e) => onChange(e.target.value)}
        onBlur={onBlur}
      />
    </FieldShell>
  );
}
