// Relationship field (`select` without static options): Combobox over the first choices of `_options`, filtered
// inside Combobox (accents ignored). The saved choice is shown from `Record.labels` until, or even without, the list.
// Combobox takes no onBlur or aria-describedby: a wrapper reports leaving the field; hint and error stay visible.
import { useQuery } from "@tanstack/react-query";
import { queryKeys, useApi } from "../../api/queries";
import { Combobox, type ComboboxOption } from "../../tino-ui";
import type { SelectField as SelectFieldNode } from "../../schema";
import type { FieldProps } from "./field-props";
import { FieldShell } from "./field-shell";

export function RelationshipField({ field, value, onChange, onBlur, error, ids, ctx }: FieldProps<SelectFieldNode>) {
  const api = useApi();
  const params = { record: ctx.recordKey };
  const choices = useQuery({
    queryKey: queryKeys.options(ctx.resource, field.name, params),
    queryFn: ({ signal }) => api.options(ctx.resource, field.name, params, signal),
    staleTime: 60_000,
  });

  const current = value === null ? null : String(value);
  const options: ComboboxOption[] = (choices.data?.data ?? []).map((c) => ({ value: c.value, label: c.label }));
  const saved = ctx.labels[field.name];
  if (current !== null && saved !== undefined && !options.some((o) => o.value === current)) {
    options.unshift({ value: current, label: saved });
  }

  return (
    <FieldShell field={field} ids={ids} error={error}>
      <div
        className="w-full min-w-0"
        onBlur={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node | null)) onBlur();
        }}
      >
        <Combobox
          id={ids.control}
          label={field.label}
          value={current}
          onChange={onChange}
          options={options}
          placeholder={field.placeholder ?? ctx.text.selectPlaceholder}
          invalid={Boolean(error)}
          disabled={field.disabled}
        />
      </div>
    </FieldShell>
  );
}
