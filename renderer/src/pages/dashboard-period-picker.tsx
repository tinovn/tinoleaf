// Page-level period picker rendered inside `PageHeader.actions` on `DashboardPage` (schema v1.14).
// Syncs `?period=`, `?from=`, `?to=`, and `?compare=` with the URL without computing local browser dates for
// presets (the server resolves calendar boundaries in `panel.timezone`). Desktop (`≥ 1024 px`) shows `Segmented`,
// narrow viewports collapse presets into `SelectInput`, and `allow_custom` / `allow_compare` add `DateRangeInput`
// and `Switch` using native `tino-ui` components only.
import { useId, useMemo } from "react";
import { DateRangeInput, Segmented, SelectInput, Switch } from "../tino-ui";
import type { Text } from "../i18n";
import type { WidgetPeriodParams } from "../nodes/widgets/widget-props";
import type { DashboardPeriodSpec } from "../schema";

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

export interface DashboardPeriodState {
  /** Selected mode in the UI: one of `spec.presets[].value` or `"custom"`. */
  mode: string;
  /** Start date (`YYYY-MM-DD`) in URL when `mode === "custom"`. */
  from: string;
  /** End date (`YYYY-MM-DD`) in URL when `mode === "custom"`. */
  to: string;
  /** Whether `"So với kỳ trước"` is currently enabled. */
  compare: boolean;
  /** Validated query parameters forwarded to `GET {path}/_widgets/{id}`. */
  query: WidgetPeriodParams;
}

export function isValidIsoDateRange(from: string, to: string): boolean {
  return ISO_DATE.test(from) && ISO_DATE.test(to) && from <= to;
}

/** Parses `?period`, `?from`, `?to`, and `?compare` against `spec`, falling back safely to defaults. */
export function readDashboardPeriodState(spec: DashboardPeriodSpec, params: URLSearchParams): DashboardPeriodState {
  const validPresets = new Set<string>(spec.presets.map((p) => p.value));
  const rawPeriod = params.get("period")?.trim() ?? "";
  const rawFrom = params.get("from")?.trim() ?? "";
  const rawTo = params.get("to")?.trim() ?? "";
  const rawCompare = params.get("compare")?.trim() ?? "";

  let compare = false;
  if (spec.allow_compare) {
    if (rawCompare === "1" || rawCompare === "true") compare = true;
    else if (rawCompare === "0" || rawCompare === "false") compare = false;
    else compare = Boolean(spec.default_compare);
  }
  const compareQuery: { compare?: "0" | "1" } = spec.allow_compare ? { compare: compare ? "1" : "0" } : {};

  if (rawPeriod === "custom" && spec.allow_custom) {
    if (isValidIsoDateRange(rawFrom, rawTo)) {
      return {
        mode: "custom",
        from: rawFrom,
        to: rawTo,
        compare,
        query: { period: "custom", from: rawFrom, to: rawTo, ...compareQuery },
      };
    }
    return {
      mode: "custom",
      from: rawFrom,
      to: rawTo,
      compare,
      query: { period: spec.default_period, ...compareQuery },
    };
  }

  const preset = validPresets.has(rawPeriod) ? rawPeriod : spec.default_period;
  return {
    mode: preset,
    from: "",
    to: "",
    compare,
    query: { period: preset, ...compareQuery },
  };
}

/** Builds a new dashboard URL preserving unrelated query parameters while updating period params cleanly. */
export function buildDashboardPeriodHref(
  pathname: string,
  currentParams: URLSearchParams,
  spec: DashboardPeriodSpec,
  next: { mode: string; from?: string; to?: string; compare: boolean },
): string {
  const params = new URLSearchParams(currentParams);
  params.delete("period");
  params.delete("from");
  params.delete("to");
  params.delete("compare");
  params.set("period", next.mode);
  if (next.mode === "custom" && next.from && next.to) {
    params.set("from", next.from);
    params.set("to", next.to);
  }
  if (spec.allow_compare) {
    if (next.compare) {
      params.set("compare", "1");
    } else if (spec.default_compare) {
      params.set("compare", "0");
    }
  }
  const search = params.toString();
  return search ? `${pathname}?${search}` : pathname;
}

export interface DashboardPeriodPickerProps {
  spec: DashboardPeriodSpec;
  mode: string;
  from: string;
  to: string;
  compare: boolean;
  text: Text;
  onModeChange: (mode: string) => void;
  onRangeChange: (range: { from: string; to: string }) => void;
  onCompareChange: (compare: boolean) => void;
}

export function DashboardPeriodPicker({
  spec,
  mode,
  from,
  to,
  compare,
  text,
  onModeChange,
  onRangeChange,
  onCompareChange,
}: DashboardPeriodPickerProps) {
  const compareId = useId();
  const options = useMemo<Array<[string, string]>>(() => {
    const items: Array<[string, string]> = spec.presets.map((p) => [p.value, p.label]);
    if (spec.allow_custom) {
      items.push(["custom", text.dashboardPeriodCustom]);
    }
    return items;
  }, [spec.presets, spec.allow_custom, text.dashboardPeriodCustom]);

  const selectOptions = useMemo(
    () => options.map(([value, label]) => ({ value, label })),
    [options],
  );

  return (
    <div className="flex max-w-full min-w-0 flex-wrap items-center justify-end gap-2.5 max-sm:w-full max-sm:justify-start">
      <div className="hidden lg:inline-flex">
        <Segmented
          label={text.dashboardPeriodLabel}
          value={mode}
          options={options}
          onChange={onModeChange}
        />
      </div>
      <div className="min-w-[132px] max-w-full lg:hidden">
        <SelectInput
          variant="filter"
          aria-label={text.dashboardPeriodLabel}
          value={mode}
          options={selectOptions}
          onChange={(event) => onModeChange(event.target.value)}
        />
      </div>
      {spec.allow_custom && mode === "custom" && (
        <DateRangeInput
          variant="filter"
          from={from}
          to={to}
          onChange={onRangeChange}
          className="max-w-full"
        />
      )}
      {spec.allow_compare && (
        <label
          htmlFor={compareId}
          className="inline-flex min-h-9 cursor-pointer items-center gap-2 rounded-full bg-panel px-3 py-1 text-[13px] font-medium text-ink-2 shadow-ctl ring-1 ring-line-strong"
        >
          <Switch id={compareId} checked={compare} onChange={onCompareChange} />
          <span className="whitespace-nowrap">{text.dashboardPeriodCompare}</span>
        </label>
      )}
    </div>
  );
}
