// `datetime` field: the design system date and time picker shows and takes wall time in the panel time zone; the value
// is RFC 3339 with the zone's offset (http-contract.md §1), null when empty.
import { useMemo } from "react";
import { fromLocalInput, toLocalInput } from "../../form/datetime-value";
import { formatLunarCaption, lunarDaySub, lunarFromIsoValue } from "../../i18n/vi-lunar";
import { DateTimeInput } from "../../tino-ui";
import type { DatetimeField as DatetimeFieldNode } from "../../schema";
import { controlProps, type FieldProps } from "./field-props";
import { FieldShell } from "./field-shell";

export function DatetimeField({ field, value, onChange, onBlur, error, ids, ctx }: FieldProps<DatetimeFieldNode>) {
  const iso = typeof value === "string" ? value : null;
  const daySub = useMemo(
    () => (field.lunar ? (d: Date) => lunarDaySub(d, ctx.locale) : undefined),
    [field.lunar, ctx.locale],
  );
  const lunar = field.lunar && iso ? lunarFromIsoValue(iso, "datetime", ctx.timezone) : undefined;

  return (
    <FieldShell field={field} ids={ids} error={error}>
      <DateTimeInput
        {...controlProps(field, ids, error)}
        type="datetime-local"
        invalid={Boolean(error)}
        value={toLocalInput(iso, ctx.timezone)}
        daySub={daySub}
        onChange={(v) => onChange(fromLocalInput(v, ctx.timezone))}
        onBlur={onBlur}
      />
      {lunar && <p className="text-xs tabular-nums text-ink-3">{formatLunarCaption(lunar, ctx.locale)}</p>}
    </FieldShell>
  );
}
