// Schema field → its component. A `select` or `multi_select` without static options is a relationship (`_options`).
import type { Field, FieldValue, Scalar } from "../../schema";
import { CheckboxListField } from "./checkbox-list-field";
import { DateField } from "./date-field";
import { DatetimeField } from "./datetime-field";
import type { FieldContext, FieldIds } from "./field-props";
import { FileUploadField } from "./file-upload-field";
import { MoneyField } from "./money-field";
import { MultiSelectField, MultiSelectRelationshipField } from "./multi-select-field";
import { NumberField } from "./number-field";
import { RadioField } from "./radio-field";
import { RelationshipField } from "./relationship-field";
import { SelectField } from "./select-field";
import { TagsField } from "./tags-field";
import { TextField } from "./text-field";
import { TextareaField } from "./textarea-field";
import { ToggleField } from "./toggle-field";

export type { FieldContext, FieldIds, FieldProps, ValueOfField } from "./field-props";

export interface FieldNodeProps {
  field: Field;
  value: FieldValue;
  onChange: (value: FieldValue) => void;
  onBlur: () => void;
  error?: string;
  ids: FieldIds;
  ctx: FieldContext;
}

const asScalar = (value: FieldValue): Scalar => (Array.isArray(value) ? null : value);
const asStringList = (value: FieldValue): string[] => (Array.isArray(value) ? value : []);

export function FieldNode({ field, value, onChange, onBlur, error, ids, ctx }: FieldNodeProps) {
  const scalar = { value: asScalar(value), onChange: (next: Scalar) => onChange(next), onBlur, error, ids, ctx };
  const list = { value: asStringList(value), onChange: (next: string[]) => onChange(next), onBlur, error, ids, ctx };

  switch (field.type) {
    case "text":
      return <TextField field={field} {...scalar} />;
    case "textarea":
      return <TextareaField field={field} {...scalar} />;
    case "select":
      return field.options ? <SelectField field={field} {...scalar} /> : <RelationshipField field={field} {...scalar} />;
    case "toggle":
      return <ToggleField field={field} {...scalar} />;
    case "number":
      return <NumberField field={field} {...scalar} />;
    case "money":
      return <MoneyField field={field} {...scalar} />;
    case "date":
      return <DateField field={field} {...scalar} />;
    case "datetime":
      return <DatetimeField field={field} {...scalar} />;
    case "multi_select":
      return field.options ? (
        <MultiSelectField field={field} {...list} />
      ) : (
        <MultiSelectRelationshipField field={field} {...list} />
      );
    case "checkbox_list":
      return <CheckboxListField field={field} {...list} />;
    case "radio":
      return <RadioField field={field} {...scalar} />;
    case "tags":
      return <TagsField field={field} {...list} />;
    case "file_upload":
      return <FileUploadField field={field} value={value} onChange={onChange} onBlur={onBlur} error={error} ids={ids} ctx={ctx} />;
  }
}
