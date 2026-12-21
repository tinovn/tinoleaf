// Relationship field (`select` without static options): Combobox backed by server-side `_options/{resource}/{field}?q=`.
// Typing sends a debounced query to the server and shows loading state until results arrive. The saved choice comes
// from `Record.labels` until, or even without, the initial list.
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import type { OptionsParams } from "../../api/client";
import { queryKeys, useApi } from "../../api/queries";
import { Combobox, type ComboboxOption } from "../../tino-ui";
import type { SelectField as SelectFieldNode } from "../../schema";
import type { FieldProps } from "./field-props";
import { FieldShell } from "./field-shell";

export function RelationshipField({ field, value, onChange, onBlur, error, ids, ctx }: FieldProps<SelectFieldNode>) {
  const api = useApi();
  const [search, setSearch] = useState("");
  const [picked, setPicked] = useState<ComboboxOption | null>(null);
  const trimmed = search.trim();
  const params: OptionsParams = { record: ctx.recordKey };
  if (trimmed) params.q = trimmed;
  if (ctx.actionName) params.action = ctx.actionName;
  const customScope = ctx.customPage;
  const choices = useQuery({
    queryKey: customScope
      ? queryKeys.customPageOptions(customScope.page, customScope.block, field.name, params)
      : queryKeys.options(ctx.resource, field.name, params),
    queryFn: ({ signal }) =>
      customScope
        ? api.customPageFormOptions(customScope.page, customScope.block, field.name, params, signal)
        : api.options(ctx.resource, field.name, params, signal),
    staleTime: 60_000,
  });

  const current = value === null ? null : String(value);
  const options: ComboboxOption[] = (choices.data?.data ?? []).map((c) => ({ value: c.value, label: c.label }));
  if (!trimmed && current !== null && !options.some((o) => o.value === current)) {
    const saved = ctx.labels[field.name];
    if (picked?.value === current) options.unshift(picked);
    else if (saved !== undefined) options.unshift({ value: current, label: saved });
  }

  const describedBy = [field.hint ? ids.hint : null, error ? ids.error : null].filter(Boolean).join(" ");

  return (
    <FieldShell field={field} ids={ids} error={error}>
      <Combobox
        id={ids.control}
        label={field.label}
        value={current}
        onChange={(next) => {
          const chosen = options.find((o) => o.value === next);
          if (chosen) setPicked(chosen);
          setSearch("");
          onChange(next);
        }}
        options={options}
        onQueryChange={setSearch}
        loading={choices.isFetching}
        onBlur={() => {
          setSearch("");
          onBlur();
        }}
        aria-describedby={describedBy || undefined}
        placeholder={field.placeholder ?? ctx.text.selectPlaceholder}
        invalid={Boolean(error)}
        disabled={field.disabled}
      />
    </FieldShell>
  );
}
