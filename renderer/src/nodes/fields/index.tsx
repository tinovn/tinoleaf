// Schema field → its component. A `select` without static options is a relationship (choices from `_options`).
import type { Field } from "../../schema";
import { DateField } from "./date-field";
import { DatetimeField } from "./datetime-field";
import type { FieldProps } from "./field-props";
import { MoneyField } from "./money-field";
import { NumberField } from "./number-field";
import { RelationshipField } from "./relationship-field";
import { SelectField } from "./select-field";
import { TextField } from "./text-field";
import { TextareaField } from "./textarea-field";
import { ToggleField } from "./toggle-field";

export type { FieldContext, FieldIds, FieldProps } from "./field-props";

export function FieldNode(props: Omit<FieldProps<Field>, "field"> & { field: Field }) {
  const { field, ...rest } = props;
  switch (field.type) {
    case "text":
      return <TextField field={field} {...rest} />;
    case "textarea":
      return <TextareaField field={field} {...rest} />;
    case "select":
      return field.options ? <SelectField field={field} {...rest} /> : <RelationshipField field={field} {...rest} />;
    case "toggle":
      return <ToggleField field={field} {...rest} />;
    case "number":
      return <NumberField field={field} {...rest} />;
    case "money":
      return <MoneyField field={field} {...rest} />;
    case "date":
      return <DateField field={field} {...rest} />;
    case "datetime":
      return <DatetimeField field={field} {...rest} />;
  }
}
