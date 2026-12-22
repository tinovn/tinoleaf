// `datetime` field: the design system date and time picker shows and takes wall time in the panel time zone; the value
// is RFC 3339 with the zone's offset (http-contract.md §1), null when empty.
import { useMemo } from "react";
import { fromLocalInput, toLocalInput } from "../../form/datetime-value";
import { useLunar } from "../../i18n/use-lunar";
import { DateTimeInput } from "../../tino-ui";
import type { DatetimeField as DatetimeFieldNode } from "../../schema";
import { controlProps, type FieldProps } from "./field-props";
import { FieldShell } from "./field-shell";

export function DatetimeField({ field, value, onChange, onBlur, error, ids, ctx }: FieldProps<DatetimeFieldNode>) {
  const iso = typeof value === "string" ? value : null;
  const calendar = useLunar(field.lunar);
  const daySub = useMemo(
    () => (calendar ? (d: Date) => calendar.lunarDaySub(d, ctx.locale) : undefined),
    [calendar, ctx.locale],
  );
  const lunar = iso ? calendar?.lunarFromIsoValue(iso, "datetime", ctx.timezone) : undefined;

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
      {calendar && lunar && <p className="text-xs tabular-nums text-ink-3">{calendar.formatLunarCaption(lunar, ctx.locale)}</p>}
    </FieldShell>
  );
}
