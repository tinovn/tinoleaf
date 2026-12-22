// `date` field: the design system date picker; the value is "YYYY-MM-DD" (http-contract.md §1), null when empty.
import { useMemo } from "react";
import { useLunar } from "../../i18n/use-lunar";
import { DateTimeInput } from "../../tino-ui";
import type { DateField as DateFieldNode } from "../../schema";
import { controlProps, type FieldProps } from "./field-props";
import { FieldShell } from "./field-shell";

export function DateField({ field, value, onChange, onBlur, error, ids, ctx }: FieldProps<DateFieldNode>) {
  const iso = typeof value === "string" ? value : "";
  const calendar = useLunar(field.lunar);
  const daySub = useMemo(
    () => (calendar ? (d: Date) => calendar.lunarDaySub(d, ctx.locale) : undefined),
    [calendar, ctx.locale],
  );
  const lunar = iso ? calendar?.lunarFromIsoValue(iso, "date", ctx.timezone) : undefined;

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
      {calendar && lunar && <p className="text-xs tabular-nums text-ink-3">{calendar.formatLunarCaption(lunar, ctx.locale)}</p>}
    </FieldShell>
  );
}
