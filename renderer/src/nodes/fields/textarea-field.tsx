// `textarea` field: full-width Textarea in FieldShell with optional character counter when `max_length` is set.
import { Textarea } from "../../tino-ui";
import type { TextareaField as Node } from "../../schema";
import { controlProps, type FieldProps } from "./field-props";
import { FieldShell } from "./field-shell";

export function TextareaField({ field, value, onChange, onBlur, error, ids }: FieldProps<Node>) {
  return (
    <FieldShell field={field} ids={ids} error={error} block>
      <Textarea
        {...controlProps(field, ids, error)}
        rows={field.rows ?? 4}
        maxLength={field.max_length}
        showCount={field.max_length !== undefined}
        placeholder={field.placeholder}
        invalid={Boolean(error)}
        value={value === null ? "" : String(value)}
        onChange={(e) => onChange(e.target.value === "" ? null : e.target.value)}
        onBlur={onBlur}
      />
    </FieldShell>
  );
}
