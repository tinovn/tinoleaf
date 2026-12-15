// Shared context, ids and a stateful harness for form field tests: the harness keeps the value like the form engine
// does, so typing builds on what was typed, and `update` changes the outer value (a form reset).
import { render, type RenderResult } from "@testing-library/react";
import { useState, type ComponentType, type ReactNode } from "react";
import { vi, type Mock } from "vitest";
import { vi as viText } from "../../i18n/vi";
import type { Field } from "../../schema";
import type { FieldContext, FieldIds, FieldProps, ValueOfField } from "./field-props";

export const defaultCtx: FieldContext = {
  locale: "vi",
  timezone: "Asia/Ho_Chi_Minh",
  text: viText,
  resource: "products",
  labels: {},
  multiLabels: {},
};

export const defaultIds: FieldIds = { control: "c", hint: "h", error: "e" };

interface HarnessProps<F extends Field> {
  Component: ComponentType<FieldProps<F>>;
  field: F;
  initialValue: ValueOfField<F>;
  onChange: (value: ValueOfField<F>) => void;
  onBlur: () => void;
  error?: string;
  ids: FieldIds;
  ctx: FieldContext;
}

function StatefulField<F extends Field>({
  Component,
  field,
  initialValue,
  onChange,
  onBlur,
  error,
  ids,
  ctx,
}: HarnessProps<F>) {
  const [value, setValue] = useState<ValueOfField<F>>(initialValue);
  const [seen, setSeen] = useState<ValueOfField<F>>(initialValue);
  if (initialValue !== seen) {
    setSeen(initialValue);
    setValue(initialValue);
  }
  return (
    <Component
      field={field}
      value={value}
      onChange={(next) => {
        setValue(next);
        onChange(next);
      }}
      onBlur={onBlur}
      error={error}
      ids={ids}
      ctx={ctx}
    />
  );
}

export interface RenderFieldOptions<F extends Field> {
  field: F;
  value?: ValueOfField<F>;
  error?: string;
  ctx?: Partial<FieldContext>;
  wrapper?: ComponentType<{ children: ReactNode }>;
}

export interface RenderFieldResult<F extends Field> extends RenderResult {
  onChange: Mock<(value: ValueOfField<F>) => void>;
  onBlur: Mock<() => void>;
  update: (next: Partial<RenderFieldOptions<F>>) => void;
}

function emptyValue<F extends Field>(field: F): ValueOfField<F> {
  const empty =
    field.type === "multi_select" ||
    field.type === "checkbox_list" ||
    field.type === "tags" ||
    (field.type === "file_upload" && Boolean(field.multiple))
      ? []
      : null;
  return empty as ValueOfField<F>;
}

export function renderField<F extends Field>(
  Component: ComponentType<FieldProps<F>>,
  options: RenderFieldOptions<F>,
): RenderFieldResult<F> {
  const onChange = vi.fn<(value: ValueOfField<F>) => void>();
  const onBlur = vi.fn<() => void>();
  let current = { ...options };

  const element = (opts: RenderFieldOptions<F>) => (
    <StatefulField
      Component={Component}
      field={opts.field}
      initialValue={opts.value ?? emptyValue(opts.field)}
      onChange={onChange}
      onBlur={onBlur}
      error={opts.error}
      ids={defaultIds}
      ctx={{ ...defaultCtx, ...opts.ctx }}
    />
  );

  const result = render(element(current), { wrapper: current.wrapper });
  const update = (next: Partial<RenderFieldOptions<F>>) => {
    current = { ...current, ...next };
    result.rerender(element(current));
  };

  return { ...result, onChange, onBlur, update };
}

/** The ids a control's aria-describedby points to. */
export const describedBy = (el: HTMLElement) => (el.getAttribute("aria-describedby") ?? "").split(" ").filter(Boolean);
