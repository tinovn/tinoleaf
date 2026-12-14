// `toggle` field: Switch in FieldShell, wired with id, aria-describedby and aria-invalid so validation errors focus
// the switch directly and clicking the FieldRow label toggles it.
import { Switch } from "../../tino-ui";
import type { ToggleField as Node } from "../../schema";
import type { FieldProps } from "./field-props";
import { FieldShell } from "./field-shell";

export function ToggleField({ field, value, onChange, onBlur, error, ids }: FieldProps<Node>) {
  const describedBy = [field.hint ? ids.hint : null, error ? ids.error : null].filter(Boolean).join(" ");
  return (
    <FieldShell field={field} ids={ids} error={error}>
      <Switch
        id={ids.control}
        checked={value === true}
        onChange={(v) => onChange(v)}
        onBlur={onBlur}
        invalid={Boolean(error)}
        aria-required={field.required || undefined}
        aria-describedby={describedBy || undefined}
        disabled={field.disabled}
      />
    </FieldShell>
  );
}
