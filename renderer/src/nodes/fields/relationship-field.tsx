// `relationship` field. Placeholder: a plain text input of the raw value; the real field and its tests come next.
import { TextInput } from "../../tino-ui";
import type { SelectField as Node } from "../../schema";
import { controlProps, type FieldProps } from "./field-props";
import { FieldShell } from "./field-shell";

export function RelationshipField({ field, value, onChange, onBlur, error, ids }: FieldProps<Node>) {
  return (
    <FieldShell field={field} ids={ids} error={error}>
      <TextInput
        {...controlProps(field, ids, error)}
        invalid={Boolean(error)}
        value={value === null ? "" : String(value)}
        onChange={(e) => onChange(e.target.value)}
        onBlur={onBlur}
      />
    </FieldShell>
  );
}
