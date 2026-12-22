// `text` field: TextInput with `input` type (email, tel, url), `mono` for codes, `suffix` as the unit, `placeholder`,
// `max_length` as the browser limit too. Empty text is sent as null (the form engine does that).
import { TextInput } from "../../tino-ui";
import type { TextField as TextFieldNode } from "../../schema";
import { controlProps, type FieldProps } from "./field-props";
import { FieldShell } from "./field-shell";

export function TextField({ field, value, onChange, onBlur, error, ids }: FieldProps<TextFieldNode>) {
  const defaultType =
    field.vn_format === "phone" || field.vn_format === "phone_with_landline" ? "tel" : "text";
  const inputMode = !field.input && field.vn_format === "cccd" ? "numeric" : undefined;

  return (
    <FieldShell field={field} ids={ids} error={error}>
      <TextInput
        {...controlProps(field, ids, error)}
        type={field.input ?? defaultType}
        inputMode={inputMode}
        mono={field.mono}
        unit={field.suffix}
        invalid={Boolean(error)}
        placeholder={field.placeholder}
        maxLength={field.max_length}
        autoComplete="off"
        value={value === null ? "" : String(value)}
        onChange={(e) => onChange(e.target.value)}
        onBlur={onBlur}
      />
    </FieldShell>
  );
}
