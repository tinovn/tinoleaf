// Month filter (`filter[name]=YYYY-MM`, schema/v1 1.23): a year with its twelve months. MonthGrid stands inside the
// filter panel; MonthPicker is the pill that opens it on the toolbar.
import { ChevronDown, ChevronLeft, ChevronRight } from "lucide-react";
import { useState } from "react";
import { cx, FOCUS_RING, Popover } from "../../tino-ui";
import { formatMonth } from "../../format";
import { useText } from "../../i18n";
import type { Locale } from "../../schema";

export interface MonthGridProps {
  /** `YYYY-MM`, or empty for every month. */
  value: string;
  onChange: (value: string) => void;
  locale: Locale;
  timezone?: string;
}

const MONTHS = Array.from({ length: 12 }, (_, i) => String(i + 1).padStart(2, "0"));
const STEP = "grid size-10 place-items-center rounded-full text-ink-2 hover:bg-panel-3 hover:text-ink";

/** This year in the panel's time zone. */
const thisYear = (timeZone?: string) =>
  Number(new Intl.DateTimeFormat("en-GB", { timeZone, year: "numeric" }).format(new Date()));

export function MonthGrid({ value, onChange, locale, timezone }: MonthGridProps) {
  const t = useText();
  const [year, setYear] = useState(() => Number(/^(\d{4})-/.exec(value)?.[1] ?? thisYear(timezone)));
  return (
    <div>
      <div className="flex items-center justify-between">
        <button type="button" aria-label={t.previousYear} onClick={() => setYear(year - 1)} className={cx(STEP, FOCUS_RING)}>
          <ChevronLeft aria-hidden="true" className="size-4" strokeWidth={2} />
        </button>
        <span aria-live="polite" className="text-sm font-semibold text-ink tabular-nums">
          {year}
        </span>
        <button type="button" aria-label={t.nextYear} onClick={() => setYear(year + 1)} className={cx(STEP, FOCUS_RING)}>
          <ChevronRight aria-hidden="true" className="size-4" strokeWidth={2} />
        </button>
      </div>
      <div className="mt-1 grid grid-cols-4 gap-1">
        {MONTHS.map((month) => {
          const key = `${year}-${month}`;
          const chosen = key === value;
          return (
            <button
              key={month}
              type="button"
              aria-label={formatMonth(key, locale)}
              aria-pressed={chosen}
              // Choosing the open month again shows every month.
              onClick={() => onChange(chosen ? "" : key)}
              className={cx(
                "h-10 rounded-[10px] text-[13.5px] font-medium tabular-nums",
                chosen ? "bg-brand-fill text-on-brand" : "text-ink hover:bg-panel-3",
                FOCUS_RING,
              )}
            >
              {locale === "vi" ? Number(month) : formatMonth(key, locale).slice(0, 3)}
            </button>
          );
        })}
      </div>
    </div>
  );
}

export function MonthPicker({ label, value, onChange, ...grid }: MonthGridProps & { label: string }) {
  const t = useText();
  const [open, setOpen] = useState(false);
  const choose = (next: string) => {
    onChange(next);
    setOpen(false);
  };
  const text = value ? `${label}: ${formatMonth(value, grid.locale)}` : t.filterAllOf(label);
  return (
    <Popover
      label={text}
      open={open}
      onOpenChange={setOpen}
      className="w-[280px] max-w-[calc(100vw-2rem)]"
      triggerClassName={cx(
        "inline-flex h-[38px] items-center gap-2 rounded-full px-4 text-sm font-medium whitespace-nowrap text-ink ring-1 ring-inset",
        value ? "bg-brand-50 ring-brand-ink" : "bg-panel ring-line-2 hover:ring-ink-4",
      )}
      trigger={
        <>
          {text}
          <ChevronDown aria-hidden="true" className="size-4 text-ink-3" strokeWidth={2} />
        </>
      }
    >
      <MonthGrid value={value} onChange={choose} {...grid} />
      {value && (
        <button
          type="button"
          onClick={() => choose("")}
          className={cx("mt-2 h-10 w-full rounded-[10px] text-[13.5px] font-semibold text-brand-ink hover:bg-panel-3", FOCUS_RING)}
        >
          {t.filterAll}
        </button>
      )}
    </Popover>
  );
}
