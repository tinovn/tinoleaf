// `date` field: the design system date picker; the value is "YYYY-MM-DD" (http-contract.md §1), null when empty.
import { DateTimeInput } from "../../tino-ui";
import type { DateField as DateFieldNode } from "../../schema";
import { controlProps, type FieldProps } from "./field-props";
import { FieldShell } from "./field-shell";

export function DateField({ field, value, onChange, onBlur, error, ids }: FieldProps<DateFieldNode>) {
  return (
    <FieldShell field={field} ids={ids} error={error}>
      <DateTimeInput
        {...controlProps(field, ids, error)}
        type="date"
        invalid={Boolean(error)}
        value={typeof value === "string" ? value : ""}
        onChange={(v) => onChange(v || null)}
        onBlur={onBlur}
      />
    </FieldShell>
  );
}
