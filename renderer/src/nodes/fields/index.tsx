// Schema field → its component. A `select` or `multi_select` without static options is a relationship (`_options`).
import type { Field, FieldValue, Scalar } from "../../schema";
import { asRepeaterItems } from "../../form/repeater-utils";
import { LazySection } from "../../lazy/lazy-boundary";
import { formExtrasLoader } from "../../lazy/loaders";
import { Skeleton } from "../../tino-ui";
import { CheckboxListField } from "./checkbox-list-field";
import { DateField } from "./date-field";
import { DatetimeField } from "./datetime-field";
import { DependentSelectField } from "./dependent-select-field";
import type { FieldContext, FieldIds } from "./field-props";
import { FieldShell } from "./field-shell";
import { JsonField } from "./json-field";
import { MoneyField } from "./money-field";
import {
  MultiSelectDependentField,
  MultiSelectField,
  MultiSelectRelationshipField,
} from "./multi-select-field";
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
  disabled?: boolean;
  ids: FieldIds;
  ctx: FieldContext;
}

const asScalar = (value: FieldValue): Scalar => (Array.isArray(value) ? null : value);
const asStringList = (value: FieldValue): string[] =>
  Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : [];

export function FieldNode({ field, value, onChange, onBlur, error, disabled, ids, ctx }: FieldNodeProps) {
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
      return resolved.options ? <SelectField field={resolved} {...scalar} /> : <RelationshipField field={resolved} {...scalar} />;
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
      return resolved.options ? (
        <MultiSelectField field={resolved} {...list} />
      ) : (
        <MultiSelectRelationshipField field={resolved} {...list} />
      );
    case "checkbox_list":
      return <CheckboxListField field={resolved} {...list} />;
    case "radio":
      return <RadioField field={resolved} {...scalar} />;
    case "tags":
      return <TagsField field={resolved} {...list} />;
    case "file_upload": {
      const fileField = resolved;
      return (
        <LazySection
          loader={formExtrasLoader}
          fallback={
            <FieldShell field={fileField} ids={ids} error={error}>
              <div id={ids.control} tabIndex={-1} role="status" aria-busy="true" aria-label={ctx.text.loading}>
                <Skeleton className="h-24 w-full rounded-tile" />
              </div>
            </FieldShell>
          }
          renderError={(banner) => (
            <FieldShell field={fileField} ids={ids} error={error}>
              <div id={ids.control} tabIndex={-1}>
                {banner}
              </div>
            </FieldShell>
          )}
          render={({ FileUploadField }) => (
            <FileUploadField
              field={fileField}
              value={value}
              onChange={onChange}
              onBlur={onBlur}
              error={error}
              ids={ids}
              ctx={ctx}
            />
          )}
        />
      );
    }
    case "json":
      return <JsonField field={resolved} {...scalar} />;
    case "repeater": {
      const repeaterField = resolved;
      return (
        <LazySection
          loader={formExtrasLoader}
          fallback={
            <FieldShell field={repeaterField} ids={ids} error={error}>
              <div id={ids.control} tabIndex={-1} role="status" aria-busy="true" aria-label={ctx.text.loading}>
                <Skeleton className="h-28 w-full rounded-tile" />
              </div>
            </FieldShell>
          }
          renderError={(banner) => (
            <FieldShell field={repeaterField} ids={ids} error={error}>
              <div id={ids.control} tabIndex={-1}>
                {banner}
              </div>
            </FieldShell>
          )}
          render={({ RepeaterField }) => (
            <RepeaterField
              field={repeaterField}
              value={asRepeaterItems(value)}
              onChange={(next) => onChange(next)}
              onBlur={onBlur}
              error={error}
              ids={ids}
              ctx={ctx}
            />
          )}
        />
      );
    }
  }
}
