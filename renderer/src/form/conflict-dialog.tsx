// Optimistic concurrency comparison modal (`409 RecordConflictError`, schema/v1 1.19).
// Built strictly from tino-ui primitives (`Dialog`, `Banner`, `DataTable`, `StatusBadge`, `Button`).
// Hard security invariant: NEVER displays any server value that the server did not send in `conflict.current_data`;
// omitted fields and masked out-of-scope foreign keys render explicitly as `t.conflictOutOfScope` ("Ngoài phạm vi xem").
import { useMemo, type ReactNode } from "react";
import { Banner, Button, DataTable, Dialog, StatusBadge, type Column } from "../tino-ui";
import { formatDate, formatDateTime, formatMoney, formatNumber } from "../format";
import { useText, type Text } from "../i18n";
import type { Choice, Field, FieldValue, Locale, RecordConflictError } from "../schema";
import { asRepeaterItems, equalFieldValue, isArrayField, normalizeFieldValue, serializeRepeaterItems } from "./repeater-utils";
import type { Values } from "./use-form-state";

export interface ConflictDialogProps {
  open: boolean;
  fields: readonly Field[];
  baselineValues: Values;
  userValues: Values;
  userLabels?: Readonly<Record<string, string>>;
  userMultiLabels?: Readonly<Record<string, Readonly<Record<string, string>>>>;
  conflict: RecordConflictError | null;
  locale: Locale;
  timezone: string;
  submitting: boolean;
  onBackToForm: () => void;
  onReloadServer: () => void;
  onOverwriteMine: () => void;
}

interface ConflictComparisonRow {
  name: string;
  label: string;
  badge: "both" | "server" | null;
  yours: ReactNode;
  server: ReactNode;
}

function isRelationshipSelect(field: Field): boolean {
  return field.type === "select" && !field.options && !field.options_from_server;
}

function staticOptionsOf(field: Field): readonly Choice[] | undefined {
  if (field.type === "select" || field.type === "radio" || field.type === "multi_select" || field.type === "checkbox_list") {
    return field.options;
  }
  return undefined;
}

function fieldChangedBetween(field: Field, a: FieldValue | undefined, b: FieldValue | undefined): boolean {
  if (field.type === "repeater") {
    const left = serializeRepeaterItems(field, asRepeaterItems(a));
    const right = serializeRepeaterItems(field, asRepeaterItems(b));
    return !equalFieldValue(left, right);
  }
  const empty: FieldValue = isArrayField(field) ? [] : null;
  return !equalFieldValue(normalizeFieldValue(field, a ?? empty), normalizeFieldValue(field, b ?? empty));
}

function formatPreviewValue(
  field: Field,
  rawValue: FieldValue | undefined,
  labels: Readonly<Record<string, string>> | undefined,
  multiLabels: Readonly<Record<string, Readonly<Record<string, string>>>> | undefined,
  locale: Locale,
  timezone: string,
  t: Text,
): ReactNode {
  const value = normalizeFieldValue(field, rawValue);
  if (value === null || value === undefined || value === "") {
    return <span className="text-ink-3">{"\u2014"}</span>;
  }
  if (Array.isArray(value)) {
    if (value.length === 0) {
      return <span className="text-ink-3">{"\u2014"}</span>;
    }
    if (field.type === "repeater") {
      return <span className="tabular-nums">{formatNumber(value.length, locale)}</span>;
    }
    const opts = staticOptionsOf(field);
    const map = multiLabels?.[field.name];
    const items = (value as string[]).map((item) => {
      const str = String(item);
      return map?.[str] ?? opts?.find((o) => o.value === str)?.label ?? str;
    });
    return <span className="break-words">{items.join(", ")}</span>;
  }
  switch (field.type) {
    case "toggle":
      return <span>{value ? t.valueYes : t.valueNo}</span>;
    case "money":
      return typeof value === "number" ? (
        <span className="tabular-nums">{formatMoney(value, field.currency, locale, field.decimals ?? 0)}</span>
      ) : (
        <span>{String(value)}</span>
      );
    case "number": {
      if (typeof value !== "number") return <span>{String(value)}</span>;
      const formatted = formatNumber(value, locale);
      return <span className="tabular-nums">{field.suffix ? `${formatted}\u00a0${field.suffix}` : formatted}</span>;
    }
    case "date":
      return typeof value === "string" ? (
        <span className="tabular-nums">{formatDate(value, locale)}</span>
      ) : (
        <span>{String(value)}</span>
      );
    case "datetime":
      return typeof value === "string" ? (
        <span className="tabular-nums">{formatDateTime(value, locale, timezone)}</span>
      ) : (
        <span>{String(value)}</span>
      );
    case "select":
    case "radio": {
      const str = String(value);
      const resolved = labels?.[field.name] ?? field.options?.find((o) => o.value === str)?.label ?? str;
      return <span className="break-words">{resolved}</span>;
    }
    case "json":
      return <code className="block max-w-[240px] truncate font-mono text-xs text-ink-2">{String(value)}</code>;
    default:
      return <span className="break-words">{String(value)}</span>;
  }
}

export function ConflictDialog({
  open,
  fields,
  baselineValues,
  userValues,
  userLabels,
  userMultiLabels,
  conflict,
  locale,
  timezone,
  submitting,
  onBackToForm,
  onReloadServer,
  onOverwriteMine,
}: ConflictDialogProps) {
  const t = useText();

  const rows = useMemo<ConflictComparisonRow[]>(() => {
    if (!conflict) return [];
    const currentData = conflict.current_data;
    const changedSet = new Set(conflict.changed_fields ?? []);
    const out: ConflictComparisonRow[] = [];

    for (const field of fields) {
      const userEdited = fieldChangedBetween(field, userValues[field.name], baselineValues[field.name]);
      const hasServerField = Boolean(currentData && Object.prototype.hasOwnProperty.call(currentData, field.name));
      const serverValue = hasServerField ? currentData![field.name] : undefined;

      // Out-of-scope belongs_to FK masked to `null` without label while flagged in `changed_fields`,
      // OR field omitted/redacted from `conflict.current_data` by server policy / `visible_when` / `sensitive_fields`.
      const maskedOutOfScopeRelation =
        hasServerField &&
        isRelationshipSelect(field) &&
        serverValue === null &&
        !conflict.current_labels?.[field.name] &&
        changedSet.has(field.name);
      const serverOutOfScope = !hasServerField || maskedOutOfScopeRelation;

      const serverEdited =
        changedSet.has(field.name) ||
        (hasServerField && fieldChangedBetween(field, serverValue, baselineValues[field.name]));

      if (!userEdited && !serverEdited) continue;

      const bothEdited =
        userEdited &&
        serverEdited &&
        (serverOutOfScope || fieldChangedBetween(field, userValues[field.name], serverValue));
      const badge: ConflictComparisonRow["badge"] = bothEdited ? "both" : serverEdited ? "server" : null;

      out.push({
        name: field.name,
        label: field.label,
        badge,
        yours: formatPreviewValue(field, userValues[field.name], userLabels, userMultiLabels, locale, timezone, t),
        server: serverOutOfScope ? (
          <span className="text-ink-3 italic">{t.conflictOutOfScope}</span>
        ) : (
          formatPreviewValue(
            field,
            serverValue,
            conflict.current_labels,
            conflict.current_multi_labels,
            locale,
            timezone,
            t,
          )
        ),
      });
    }

    return out;
  }, [baselineValues, conflict, fields, locale, t, timezone, userLabels, userMultiLabels, userValues]);

  const columns = useMemo<Column<ConflictComparisonRow>[]>(
    () => [
      {
        key: "field",
        header: t.conflictColField,
        cell: (row) => (
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-semibold text-ink">{row.label}</span>
            {row.badge && (
              <StatusBadge tone={row.badge === "both" ? "warn" : "info"}>
                {row.badge === "both" ? t.conflictBothEdited : t.conflictServerEdited}
              </StatusBadge>
            )}
          </div>
        ),
      },
      {
        key: "yours",
        header: t.conflictColYours,
        cell: (row) => <div className="min-w-0 text-ink">{row.yours}</div>,
      },
      {
        key: "server",
        header: t.conflictColServer,
        cell: (row) => <div className="min-w-0 font-medium text-ink">{row.server}</div>,
      },
    ],
    [t],
  );

  if (!open || !conflict) return null;

  return (
    <Dialog
      open
      onClose={() => {
        if (!submitting) onBackToForm();
      }}
      closeOnBackdrop={false}
      title={t.conflictTitle}
      className="max-w-[720px]!"
      footer={
        <>
          <Button kind="ghost" disabled={submitting} onClick={onBackToForm}>
            {t.conflictBackToForm}
          </Button>
          <Button kind="secondary" disabled={submitting} onClick={onReloadServer}>
            {t.conflictReloadServer}
          </Button>
          <Button kind="primary" disabled={submitting} onClick={onOverwriteMine}>
            {t.conflictOverwriteMine}
          </Button>
        </>
      }
    >
      <Banner tone="warn" role="alert" title={t.conflictBanner} />
      {rows.length > 0 && (
        <DataTable
          bare
          embedded
          mobile="cards"
          caption={t.conflictTitle}
          columns={columns}
          rows={rows}
          rowKey={(row) => row.name}
        />
      )}
    </Dialog>
  );
}
