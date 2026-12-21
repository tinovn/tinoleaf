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
  isValidCalendarIsoDate,
  operatorLabel,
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

function defaultValueForField(spec: FilterFieldSpec): string {
  if (spec.kind === "boolean") return "true";
  if (spec.kind === "select") return spec.options?.[0]?.value ?? "";
  return "";
}

function createDraftForField(id: number, spec: FilterFieldSpec): DraftRuleRow {
  const op = ALLOWED_OPS_BY_KIND[spec.kind][0] ?? "eq";
  const initial = defaultValueForField(spec);
  return { id, field: spec.name, op, value: initial, valueTo: initial };
}

function draftsFromQuery(query: FilterQuery | undefined, fields: readonly FilterFieldSpec[]): DraftRuleRow[] {
  if (!query?.rules.length) return [];
  const fieldMap = new Map(fields.map((f) => [f.name, f]));
  return query.rules
    .filter((r) => fieldMap.has(r.field))
    .map((r, idx) => ({
      id: idx + 1,
      field: r.field,
      op: r.op,
      value: r.value === undefined || r.value === null ? "" : String(r.value),
      valueTo: r.value_to === undefined || r.value_to === null ? "" : String(r.value_to),
    }));
}

function parseDraftScalar(raw: string, spec: FilterFieldSpec): Scalar | undefined {
  switch (spec.kind) {
    case "text": {
      const trimmed = raw.trim();
      return trimmed.length > 0 && trimmed.length <= 255 ? trimmed : undefined;
    }
    case "number": {
      const trimmed = raw.trim();
      if (!trimmed) return undefined;
      const num = Number(trimmed);
      return Number.isFinite(num) ? num : undefined;
    }
    case "money": {
      const trimmed = raw.trim();
      if (!trimmed) return undefined;
      const num = Number(trimmed);
      return Number.isInteger(num) && Number.isSafeInteger(num) ? num : undefined;
    }
    case "date": {
      const trimmed = raw.trim();
      return isValidCalendarIsoDate(trimmed) ? trimmed : undefined;
    }
    case "select":
      if (!raw) return undefined;
      if (spec.options && !spec.options.some((o) => o.value === raw)) return undefined;
      return raw;
    case "boolean":
      return raw === "false" ? false : true;
  }
}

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
  const [invalidRowIds, setInvalidRowIds] = useState<ReadonlySet<number>>(() => new Set());

  if (fields.length === 0) return null;

  const fieldMap = new Map(fields.map((f) => [f.name, f]));
  const fieldOptions = fields.map((f) => ({ value: f.name, label: f.label }));
  const joinWord = match === "any" ? t.filterJoinOr : t.filterJoinAnd;
  const moneyLocale = locale === "vi" ? "vi-VN" : "en-US";

  const clearErrors = () => {
    if (errorText !== null) setErrorText(null);
    if (invalidRowIds.size > 0) setInvalidRowIds(new Set());
  };

  const handleAddRow = () => {
    if (rows.length >= FILTER_RULES_MAX_ITEMS) return;
    const firstField = fields[0]!;
    clearErrors();
    setRows((prev) => [...prev, createDraftForField(nextId, firstField)]);
    setNextId((n) => n + 1);
  };

  const handleRemoveRow = (id: number) => {
    clearErrors();
    setRows((prev) => prev.filter((r) => r.id !== id));
  };

  const handleFieldChange = (id: number, nextFieldName: string) => {
    const spec = fieldMap.get(nextFieldName) ?? fields[0]!;
    clearErrors();
    setRows((prev) => prev.map((r) => (r.id === id ? createDraftForField(id, spec) : r)));
  };

  const handleOpChange = (id: number, nextOp: FilterRuleOp, spec: FilterFieldSpec) => {
    clearErrors();
    setRows((prev) =>
      prev.map((r) => {
        if (r.id !== id) return r;
        const fallback = defaultValueForField(spec);
        return {
          ...r,
          op: nextOp,
          value: r.value || fallback,
          valueTo: r.valueTo || fallback,
        };
      }),
    );
  };

  const handleValueChange = (id: number, side: "value" | "valueTo", val: string) => {
    clearErrors();
    setRows((prev) => prev.map((r) => (r.id === id ? { ...r, [side]: val } : r)));
  };

  const handleClear = () => {
    clearErrors();
    setRows([]);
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
      const spec = fieldMap.get(row.field);
      if (!spec) {
        badIds.add(row.id);
        continue;
      }
      if (row.op === "is_empty" || row.op === "is_not_empty") {
        built.push({ field: spec.name, op: row.op });
        continue;
      }
      const v1 = parseDraftScalar(row.value, spec);
      if (v1 === undefined) {
        badIds.add(row.id);
        continue;
      }
      if (row.op === "between") {
        const v2 = parseDraftScalar(row.valueTo, spec);
        if (v2 === undefined) {
          badIds.add(row.id);
          continue;
        }
        const ordered = typeof v1 === "number" && typeof v2 === "number" ? v1 <= v2 : String(v1) <= String(v2);
        if (!ordered) {
          badIds.add(row.id);
          rangeOrderBad = true;
          continue;
        }
        built.push({ field: spec.name, op: row.op, value: v1, value_to: v2 });
        continue;
      }
      built.push({ field: spec.name, op: row.op, value: v1 });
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
    side: "value" | "valueTo",
    ariaLabel: string,
    placeholder: string,
    invalid: boolean,
  ) => {
    const current = side === "value" ? row.value : row.valueTo;
    if (spec.kind === "select") {
      return (
        <SelectInput
          size="sm"
          aria-label={ariaLabel}
          value={current}
          onChange={(e) => handleValueChange(row.id, side, e.target.value)}
          options={(spec.options ?? []).map((o) => ({ value: o.value, label: o.label }))}
        />
      );
    }
    if (spec.kind === "boolean") {
      return (
        <SelectInput
          size="sm"
          aria-label={ariaLabel}
          value={current === "false" ? "false" : "true"}
          onChange={(e) => handleValueChange(row.id, side, e.target.value)}
          options={[
            { value: "true", label: t.valueYes },
            { value: "false", label: t.valueNo },
          ]}
        />
      );
    }
    if (spec.kind === "money") {
      const currency = spec.currency ?? "VND";
      if (currency === "VND") {
        const parsed = current.trim() === "" ? null : Number(current);
        return (
          <MoneyInput
            aria-label={ariaLabel}
            currency="VND"
            locale={moneyLocale}
            invalid={invalid}
            placeholder={placeholder}
            value={parsed !== null && Number.isFinite(parsed) ? parsed : null}
            onChange={(next) => handleValueChange(row.id, side, next === null ? "" : String(next))}
          />
        );
      }
      return (
        <TextInput
          aria-label={ariaLabel}
          inputMode="numeric"
          invalid={invalid}
          placeholder={placeholder}
          unit={currencyUnit(currency, locale)}
          value={current}
          onChange={(e) => handleValueChange(row.id, side, e.target.value.replace(/[^\d-]/g, ""))}
        />
      );
    }
    if (spec.kind === "number") {
      return (
        <TextInput
          aria-label={ariaLabel}
          inputMode="decimal"
          invalid={invalid}
          placeholder={placeholder}
          value={current}
          onChange={(e) => handleValueChange(row.id, side, e.target.value)}
        />
      );
    }
    if (spec.kind === "date") {
      return (
        <TextInput
          aria-label={ariaLabel}
          type="date"
          invalid={invalid}
          value={current}
          onChange={(e) => handleValueChange(row.id, side, e.target.value)}
        />
      );
    }
    return (
      <TextInput
        aria-label={ariaLabel}
        invalid={invalid}
        maxLength={255}
        placeholder={placeholder}
        value={current}
        onChange={(e) => handleValueChange(row.id, side, e.target.value)}
      />
    );
  };

  return (
    <div className={cx("space-y-3", hasLeadingSelects && "border-t border-line pt-3")}>
      <div className="space-y-1.5">
        <p className="text-[13px] font-semibold text-ink">{t.filterSentenceLead(resourceLabel)}</p>
        <div className="flex items-center gap-2">
          <div className="min-w-0 flex-1">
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
            const spec = fieldMap.get(row.field) ?? fields[0]!;
            const allowedOps = ALLOWED_OPS_BY_KIND[spec.kind];
            const opOptions = allowedOps.map((op) => ({ value: op, label: operatorLabel(op, t) }));
            const needsValue = row.op !== "is_empty" && row.op !== "is_not_empty";
            const isBetween = row.op === "between";
            const invalid = invalidRowIds.has(row.id);
            const pos = idx + 1;

            return (
              <div key={row.id} className="space-y-1.5">
                {idx > 0 && (
                  <p className="pl-1 text-xs font-semibold text-brand-ink">{joinWord}</p>
                )}
                <div className="space-y-2 rounded-xl bg-panel-2 p-2.5 ring-1 ring-line ring-inset">
                  <div className="flex items-center gap-1.5">
                    <div className="min-w-0 flex-1">
                      <SelectInput
                        size="sm"
                        aria-label={t.filterConditionField(pos)}
                        value={spec.name}
                        onChange={(e) => handleFieldChange(row.id, e.target.value)}
                        options={fieldOptions}
                      />
                    </div>
                    <button
                      type="button"
                      aria-label={t.filterRemoveCondition(pos)}
                      onClick={() => handleRemoveRow(row.id)}
                      className={cx(
                        "grid size-8 shrink-0 cursor-pointer place-items-center rounded-lg text-ink-3 transition-colors hover:bg-panel-3 hover:text-ink",
                        FOCUS_RING,
                      )}
                    >
                      <X aria-hidden="true" className="size-4" strokeWidth={2} />
                    </button>
                  </div>

                  <SelectInput
                    size="sm"
                    aria-label={t.filterConditionOperator(pos)}
                    value={row.op}
                    onChange={(e) => handleOpChange(row.id, e.target.value as FilterRuleOp, spec)}
                    options={opOptions}
                  />

                  {needsValue &&
                    (isBetween ? (
                      <div className="space-y-1.5">
                        {renderValueControl(
                          row,
                          spec,
                          "value",
                          t.filterConditionValueFrom(pos),
                          t.filterFromPlaceholder,
                          invalid,
                        )}
                        {renderValueControl(
                          row,
                          spec,
                          "valueTo",
                          t.filterConditionValueTo(pos),
                          t.filterToPlaceholder,
                          invalid,
                        )}
                      </div>
                    ) : (
                      renderValueControl(
                        row,
                        spec,
                        "value",
                        t.filterConditionValue(pos),
                        t.filterValuePlaceholder,
                        invalid,
                      )
                    ))}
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

      <div className="space-y-2">
        <Button
          kind="secondary"
          size="sm"
          className="w-full justify-center"
          disabled={rows.length >= FILTER_RULES_MAX_ITEMS}
          icon={<Plus aria-hidden="true" className="size-4" strokeWidth={2} />}
          onClick={handleAddRow}
        >
          {t.filterAddCondition}
        </Button>

        {(rows.length > 0 || Boolean(committed)) && (
          <div className="flex items-center justify-end gap-2 pt-0.5">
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
