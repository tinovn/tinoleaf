// Pure sub-field renderer for static field types (everything allowed inside a Repeater except nested Repeater
// itself, which RepeaterField renders directly). Keeps the module graph acyclic and free of API/query imports so
// the documentation site can import RepeaterField directly for live showcases.
import type { Field, FieldValue, Scalar } from "../../schema";
import { CheckboxListField } from "./checkbox-list-field";
import { DateField } from "./date-field";
import { DatetimeField } from "./datetime-field";
import { DependentSelectField } from "./dependent-select-field";
import type { FieldContext, FieldIds } from "./field-props";
import { MoneyField } from "./money-field";
import { MultiSelectDependentField, MultiSelectField } from "./multi-select-field";
import { NumberField } from "./number-field";
import { RadioField } from "./radio-field";
import { SelectField } from "./select-field";
import { TagsField } from "./tags-field";
import { TextField } from "./text-field";
import { TextareaField } from "./textarea-field";
import { ToggleField } from "./toggle-field";

export interface StaticFieldNodeProps {
  field: Field;
  value: FieldValue;
  onChange: (value: FieldValue) => void;
  onBlur: () => void;
  error?: string;
  disabled?: boolean;
  ids: FieldIds;
  ctx: FieldContext;
}

const asScalar = (value: FieldValue): Scalar => (Array.isArray(value) ? null : value);
const asStringList = (value: FieldValue): string[] =>
  Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : [];

export function StaticFieldNode({ field, value, onChange, onBlur, error, disabled, ids, ctx }: StaticFieldNodeProps) {
  const resolved: Field =
    disabled === undefined || disabled === Boolean(field.disabled) ? field : ({ ...field, disabled } as Field);
  const scalar = { value: asScalar(value), onChange: (next: Scalar) => onChange(next), onBlur, error, ids, ctx };
  const list = { value: asStringList(value), onChange: (next: string[]) => onChange(next), onBlur, error, ids, ctx };

  switch (resolved.type) {
    case "text":
      return <TextField field={resolved} {...scalar} />;
    case "textarea":
      return <TextareaField field={resolved} {...scalar} />;
    case "select":
      if (resolved.options_from_server) return <DependentSelectField field={resolved} {...scalar} />;
      return resolved.options ? <SelectField field={resolved} {...scalar} /> : null;
    case "toggle":
      return <ToggleField field={resolved} {...scalar} />;
    case "number":
      return <NumberField field={resolved} {...scalar} />;
    case "money":
      return <MoneyField field={resolved} {...scalar} />;
    case "date":
      return <DateField field={resolved} {...scalar} />;
    case "datetime":
      return <DatetimeField field={resolved} {...scalar} />;
    case "multi_select":
      if (resolved.options_from_server) return <MultiSelectDependentField field={resolved} {...list} />;
      return resolved.options ? <MultiSelectField field={resolved} {...list} /> : null;
    case "checkbox_list":
      return <CheckboxListField field={resolved} {...list} />;
    case "radio":
      return <RadioField field={resolved} {...scalar} />;
    case "tags":
      return <TagsField field={resolved} {...list} />;
    default:
      return null;
  }
}
