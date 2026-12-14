// `select` field with static `options`: SelectInput in form size, placeholder first (value "" → null).
import { SelectInput } from "../../tino-ui";
import type { SelectField as Node } from "../../schema";
import { controlProps, type FieldProps } from "./field-props";
import { FieldShell } from "./field-shell";

export function SelectField({ field, value, onChange, onBlur, error, ids, ctx }: FieldProps<Node>) {
  const options = [
    { value: "", label: field.placeholder ?? ctx.text.selectPlaceholder },
    ...(field.options ?? []),
  ];
  return (
    <FieldShell field={field} ids={ids} error={error}>
      <SelectInput
        {...controlProps(field, ids, error)}
        aria-invalid={Boolean(error) || undefined}
        options={options}
        value={value === null ? "" : String(value)}
        onChange={(e) => onChange(e.target.value === "" ? null : e.target.value)}
        onBlur={onBlur}
      />
    </FieldShell>
  );
}
