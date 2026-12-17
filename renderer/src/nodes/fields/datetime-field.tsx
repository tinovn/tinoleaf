// `datetime` field: the design system date and time picker shows and takes wall time in the panel time zone; the value
// is RFC 3339 with the zone's offset (http-contract.md §1), null when empty.
import { fromLocalInput, toLocalInput } from "../../form/datetime-value";
import { DateTimeInput } from "../../tino-ui";
import type { DatetimeField as DatetimeFieldNode } from "../../schema";
import { controlProps, type FieldProps } from "./field-props";
import { FieldShell } from "./field-shell";

export function DatetimeField({ field, value, onChange, onBlur, error, ids, ctx }: FieldProps<DatetimeFieldNode>) {
  return (
    <FieldShell field={field} ids={ids} error={error}>
      <DateTimeInput
        {...controlProps(field, ids, error)}
        type="datetime-local"
        invalid={Boolean(error)}
        value={toLocalInput(typeof value === "string" ? value : null, ctx.timezone)}
        onChange={(v) => onChange(fromLocalInput(v, ctx.timezone))}
        onBlur={onBlur}
      />
    </FieldShell>
  );
}
