// Sentence-based advanced filter builder embedded inside the "Bộ lọc" panel of `FilterBar` (`Table.advanced_filters`,
// schema v1.15). Composes up to 10 flat `all` ("và") / `any` ("hoặc") rules in natural Vietnamese or English using
// native `tino-ui` controls only (no left sidebar, no nested logic trees, no technical operator symbols).
import { Plus, X } from "lucide-react";
import { useState } from "react";
import { Button, cx, FOCUS_RING, MoneyInput, SelectInput, TextInput } from "../../tino-ui";
import { currencyUnit } from "../../format";
import { useText } from "../../i18n";
import type {
  FilterFieldSpec,
  FilterQuery,
  FilterRule,
  FilterRuleOp,
  Locale,
  Scalar,
} from "../../schema";
import {
  ALLOWED_OPS_BY_KIND,
  FILTER_RULES_MAX_BYTES,
  FILTER_RULES_MAX_ITEMS,
  isNextDaysCount,
  isValidCalendarIsoDate,
  operatorLabel,
  opTakesValue,
  serializeFilterQuery,
  toFilterQuery,
  utf8ByteLength,
} from "./advanced-filter-query-utils";

interface DraftRuleRow {
  id: number;
  field: string;
  op: FilterRuleOp;
  value: string;
  valueTo: string;
}

export interface SentenceFilterBuilderProps {
  resourceLabel: string;
  locale: Locale;
  fields: readonly FilterFieldSpec[];
  committed: FilterQuery | undefined;
  hasLeadingSelects?: boolean;
  onApply: (next: FilterQuery | undefined) => void;
}

const defaultVal = (spec: FilterFieldSpec) =>
  spec.kind === "boolean" ? "true" : spec.kind === "select" ? (spec.options?.[0]?.value ?? "") : "";

function createDraftForField(id: number, spec: FilterFieldSpec): DraftRuleRow {
  const initial = defaultVal(spec);
  return { id, field: spec.name, op: ALLOWED_OPS_BY_KIND[spec.kind][0] ?? "eq", value: initial, valueTo: initial };
}

function draftsFromQuery(query: FilterQuery | undefined, fields: readonly FilterFieldSpec[]): DraftRuleRow[] {
  if (!query?.rules.length) return [];
  const names = new Set(fields.map((f) => f.name));
  return query.rules
    .filter((r) => names.has(r.field))
    .map((r, idx) => ({
      id: idx + 1,
      field: r.field,
      op: r.op,
      value: r.value == null ? "" : String(r.value),
      valueTo: r.value_to == null ? "" : String(r.value_to),
    }));
}

function parseDraftScalar(raw: string, spec: FilterFieldSpec, op: FilterRuleOp): Exclude<Scalar, null> | undefined {
  if (op === "next_days") {
    const days = Number(raw.trim());
    return isNextDaysCount(days) ? days : undefined;
  }
  if (spec.kind === "boolean") return raw !== "false";
  if (spec.kind === "select") {
    return raw && (!spec.options || spec.options.some((o) => o.value === raw)) ? raw : undefined;
  }
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  if (spec.kind === "text") return trimmed.length <= 255 ? trimmed : undefined;
  if (spec.kind === "date") return isValidCalendarIsoDate(trimmed) ? trimmed : undefined;
  const num = Number(trimmed);
  if (spec.kind === "money") return Number.isSafeInteger(num) ? num : undefined;
  return Number.isFinite(num) ? num : undefined;
}

const EMPTY_IDS: ReadonlySet<number> = new Set();

export function SentenceFilterBuilder({
  resourceLabel,
  locale,
  fields,
  committed,
  hasLeadingSelects = false,
  onApply,
}: SentenceFilterBuilderProps) {
  const t = useText();
  const [match, setMatch] = useState<"all" | "any">(() => committed?.match ?? "all");
  const [rows, setRows] = useState<DraftRuleRow[]>(() => draftsFromQuery(committed, fields));
  const [nextId, setNextId] = useState<number>(() => (committed?.rules.length ?? 0) + 1);
  const [errorText, setErrorText] = useState<string | null>(null);
  const [invalidRowIds, setInvalidRowIds] = useState<ReadonlySet<number>>(EMPTY_IDS);

  if (fields.length === 0) return null;

  const findField = (name: string) => fields.find((f) => f.name === name);
  const fieldOptions = fields.map((f) => ({ value: f.name, label: f.label }));

  const clearErrors = () => {
    setErrorText(null);
    setInvalidRowIds(EMPTY_IDS);
  };

  const updateRows = (fn: (prev: DraftRuleRow[]) => DraftRuleRow[]) => {
    clearErrors();
    setRows(fn);
  };

  const handleAddRow = () => {
    if (rows.length >= FILTER_RULES_MAX_ITEMS) return;
    updateRows((prev) => [...prev, createDraftForField(nextId, fields[0]!)]);
    setNextId((n) => n + 1);
  };

  const handleRemoveRow = (id: number) => updateRows((prev) => prev.filter((r) => r.id !== id));

  const handleFieldChange = (id: number, nextFieldName: string) => {
    const spec = findField(nextFieldName) ?? fields[0]!;
    updateRows((prev) => prev.map((r) => (r.id === id ? createDraftForField(id, spec) : r)));
  };

  const handleOpChange = (id: number, nextOp: FilterRuleOp, spec: FilterFieldSpec) =>
    updateRows((prev) =>
      prev.map((r) => {
        if (r.id !== id) return r;
        // A number of days and a date do not carry over to each other.
        if ((nextOp === "next_days") !== (r.op === "next_days")) {
          return { ...r, op: nextOp, value: nextOp === "next_days" ? "7" : "", valueTo: "" };
        }
        const fallback = defaultVal(spec);
        return { ...r, op: nextOp, value: r.value || fallback, valueTo: r.valueTo || fallback };
      }),
    );

  const handleValueChange = (id: number, side: "value" | "valueTo", val: string) =>
    updateRows((prev) => prev.map((r) => (r.id === id ? { ...r, [side]: val } : r)));

  const handleClear = () => {
    updateRows(() => []);
    setMatch("all");
    if (committed) onApply(undefined);
  };

  const handleApply = () => {
    if (rows.length === 0) {
      clearErrors();
      onApply(undefined);
      return;
    }
    const built: FilterRule[] = [];
    const badIds = new Set<number>();
    let rangeOrderBad = false;

    for (const row of rows) {
      const spec = findField(row.field);
      if (spec && !opTakesValue(row.op)) {
        built.push({ field: spec.name, op: row.op });
        continue;
      }
      const v1 = spec ? parseDraftScalar(row.value, spec, row.op) : undefined;
      if (!spec || v1 === undefined) {
        badIds.add(row.id);
        continue;
      }
      if (row.op === "between") {
        const v2 = parseDraftScalar(row.valueTo, spec, row.op);
        if (v2 === undefined || !(v1 <= v2)) {
          badIds.add(row.id);
          if (v2 !== undefined) rangeOrderBad = true;
          continue;
        }
        built.push({ field: spec.name, op: row.op, value: v1, value_to: v2 });
      } else {
        built.push({ field: spec.name, op: row.op, value: v1 });
      }
    }

    if (badIds.size > 0) {
      setInvalidRowIds(badIds);
      setErrorText(rangeOrderBad ? t.filterRangeOrderError : t.filterIncompleteRule);
      return;
    }

    const query = toFilterQuery(match, built);
    const serialized = serializeFilterQuery(query);
    if (!query || !serialized || utf8ByteLength(serialized) > FILTER_RULES_MAX_BYTES) {
      setErrorText(t.filterRulesTooLong);
      return;
    }

    clearErrors();
    onApply(query);
  };

  const renderValueControl = (
    row: DraftRuleRow,
    spec: FilterFieldSpec,
    invalid: boolean,
    side: "value" | "valueTo",
    ariaLabel: string,
    placeholder: string,
  ) => {
    const current = row[side];
    if (spec.kind === "select" || spec.kind === "boolean") {
      return (
        <SelectInput
          aria-label={ariaLabel}
          value={spec.kind === "boolean" ? (current === "false" ? "false" : "true") : current}
          onChange={(e) => handleValueChange(row.id, side, e.target.value)}
          options={
            spec.kind === "boolean"
              ? [
                  { value: "true", label: t.valueYes },
                  { value: "false", label: t.valueNo },
                ]
              : (spec.options ?? []).map((o) => ({ value: o.value, label: o.label }))
          }
        />
      );
    }
    if (row.op === "next_days") {
      return (
        <TextInput
          aria-label={ariaLabel}
          inputMode="numeric"
          invalid={invalid}
          maxLength={4}
          unit={t.filterDaysUnit}
          value={current}
          onChange={(e) => handleValueChange(row.id, side, e.target.value.replace(/\D/g, ""))}
        />
      );
    }
    const currency = spec.kind === "money" ? (spec.currency ?? "VND") : undefined;
    if (currency === "VND") {
      const parsed = current.trim() ? Number(current) : null;
      return (
        <MoneyInput
          aria-label={ariaLabel}
          locale={locale === "vi" ? "vi-VN" : "en-US"}
          invalid={invalid}
          placeholder={placeholder}
          value={Number.isFinite(parsed) ? parsed : null}
          onChange={(next) => handleValueChange(row.id, side, String(next ?? ""))}
        />
      );
    }
    return (
      <TextInput
        aria-label={ariaLabel}
        type={spec.kind === "date" ? "date" : undefined}
        inputMode={currency ? "numeric" : spec.kind === "number" ? "decimal" : undefined}
        invalid={invalid}
        maxLength={spec.kind === "text" ? 255 : undefined}
        placeholder={spec.kind === "date" ? undefined : placeholder}
        unit={currency ? currencyUnit(currency, locale) : undefined}
        className={spec.kind === "date" ? "px-2.5" : undefined}
        value={current}
        onChange={(e) =>
          handleValueChange(row.id, side, currency ? e.target.value.replace(/[^\d-]/g, "") : e.target.value)
        }
      />
    );
  };

  return (
    <div className={cx("space-y-3", hasLeadingSelects && "border-t border-line pt-3")}>
      <div className="flex flex-col gap-1.5 md:flex-row md:flex-wrap md:items-center md:gap-2">
        <p className="text-[13px] font-semibold text-ink">{t.filterSentenceLead(resourceLabel)}</p>
        <div className="flex items-center gap-2">
          <div className="min-w-0 flex-1 md:w-40 md:flex-none">
            <SelectInput
              size="sm"
              aria-label={t.filterMatchLabel}
              value={match}
              onChange={(e) => {
                clearErrors();
                setMatch(e.target.value === "any" ? "any" : "all");
              }}
              options={[
                { value: "all", label: t.filterMatchAll },
                { value: "any", label: t.filterMatchAny },
              ]}
            />
          </div>
          <span className="shrink-0 text-[13px] text-ink-2">{t.filterSentenceTrail}</span>
        </div>
      </div>

      {rows.length > 0 && (
        <div className="space-y-2">
          {rows.map((row, idx) => {
            const spec = findField(row.field) ?? fields[0]!;
            const opOptions = ALLOWED_OPS_BY_KIND[spec.kind].map((op) => ({ value: op, label: operatorLabel(op, t) }));
            const needsValue = opTakesValue(row.op);
            const invalid = invalidRowIds.has(row.id);
            const pos = idx + 1;
            const valueEl = (side: "value" | "valueTo", label: string, ph: string) =>
              renderValueControl(row, spec, invalid, side, label, ph);

            return (
              <div key={row.id} className="space-y-1.5">
                {idx > 0 && (
                  <p className="pl-1 text-xs font-semibold text-brand-ink">
                    {match === "any" ? t.filterJoinOr : t.filterJoinAnd}
                  </p>
                )}
                <div className="relative flex flex-col gap-2 rounded-xl bg-panel-2 p-2.5 ring-1 ring-line ring-inset md:flex-row md:items-center md:p-2">
                  <div className="min-w-0 max-md:pr-10 md:w-36 md:shrink-0">
                    <SelectInput
                      aria-label={t.filterConditionField(pos)}
                      value={spec.name}
                      onChange={(e) => handleFieldChange(row.id, e.target.value)}
                      options={fieldOptions}
                    />
                  </div>

                  <div className="min-w-0 md:w-36 md:shrink-0">
                    <SelectInput
                      aria-label={t.filterConditionOperator(pos)}
                      value={row.op}
                      onChange={(e) => handleOpChange(row.id, e.target.value as FilterRuleOp, spec)}
                      options={opOptions}
                    />
                  </div>

                  {needsValue && (
                    <div className="min-w-0 md:flex-1">
                      {row.op === "between" ? (
                        <div className="grid gap-1.5 md:grid-cols-2 md:gap-2">
                          {valueEl("value", t.filterConditionValueFrom(pos), t.filterFromPlaceholder)}
                          {valueEl("valueTo", t.filterConditionValueTo(pos), t.filterToPlaceholder)}
                        </div>
                      ) : (
                        valueEl("value", t.filterConditionValue(pos), t.filterValuePlaceholder)
                      )}
                    </div>
                  )}

                  <button
                    type="button"
                    aria-label={t.filterRemoveCondition(pos)}
                    onClick={() => handleRemoveRow(row.id)}
                    className={cx(
                      "grid size-8 shrink-0 cursor-pointer place-items-center rounded-lg text-ink-3 transition-colors hover:bg-panel-3 hover:text-ink max-md:absolute max-md:top-3.5 max-md:right-2.5 md:ml-auto",
                      FOCUS_RING,
                    )}
                  >
                    <X aria-hidden="true" className="size-4" strokeWidth={2} />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {errorText && (
        <p role="alert" className="text-[12.5px] leading-normal text-bad">
          {errorText}
        </p>
      )}

      <div className="flex flex-col gap-2 border-t border-line pt-3 md:flex-row md:items-center md:justify-between">
        <Button
          kind="secondary"
          size="sm"
          className="w-full justify-center md:w-auto"
          disabled={rows.length >= FILTER_RULES_MAX_ITEMS}
          icon={<Plus aria-hidden="true" className="size-4" strokeWidth={2} />}
          onClick={handleAddRow}
        >
          {t.filterAddCondition}
        </Button>

        {(rows.length > 0 || Boolean(committed)) && (
          <div className="flex items-center justify-end gap-2">
            <Button kind="ghost" size="sm" onClick={handleClear}>
              {t.filterClearConditions}
            </Button>
            <Button kind="primary" size="sm" onClick={handleApply}>
              {t.filterApplyConditions}
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}
