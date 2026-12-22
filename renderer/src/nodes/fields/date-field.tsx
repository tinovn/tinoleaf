// `date` field: the design system date picker; the value is "YYYY-MM-DD" (http-contract.md §1), null when empty.
import { useMemo } from "react";
import { formatLunarCaption, lunarDaySub, lunarFromIsoValue } from "../../i18n/vi-lunar";
import { DateTimeInput } from "../../tino-ui";
import type { DateField as DateFieldNode } from "../../schema";
import { controlProps, type FieldProps } from "./field-props";
import { FieldShell } from "./field-shell";

export function DateField({ field, value, onChange, onBlur, error, ids, ctx }: FieldProps<DateFieldNode>) {
  const iso = typeof value === "string" ? value : "";
  const daySub = useMemo(
    () => (field.lunar ? (d: Date) => lunarDaySub(d, ctx.locale) : undefined),
    [field.lunar, ctx.locale],
  );
  const lunar = field.lunar && iso ? lunarFromIsoValue(iso, "date", ctx.timezone) : undefined;

  return (
    <FieldShell field={field} ids={ids} error={error}>
      <DateTimeInput
        {...controlProps(field, ids, error)}
        type="date"
        invalid={Boolean(error)}
        value={iso}
        daySub={daySub}
        onChange={(v) => onChange(v || null)}
        onBlur={onBlur}
      />
      {lunar && <p className="text-xs tabular-nums text-ink-3">{formatLunarCaption(lunar, ctx.locale)}</p>}
    </FieldShell>
  );
}
