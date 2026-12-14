// `toggle` field: Switch in FieldShell. Switch does not take id or aria-describedby; hint and error stay visible.
import { Switch } from "../../tino-ui";
import type { ToggleField as Node } from "../../schema";
import type { FieldProps } from "./field-props";
import { FieldShell } from "./field-shell";

export function ToggleField({ field, value, onChange, error, ids }: FieldProps<Node>) {
  return (
    <FieldShell field={field} ids={ids} error={error}>
      <Switch
        checked={value === true}
        onChange={(v) => onChange(v)}
        label={field.label}
        disabled={field.disabled}
      />
    </FieldShell>
  );
}
