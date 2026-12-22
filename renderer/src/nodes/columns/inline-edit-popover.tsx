// Controlled inline cell editing popover (schema v1.15, A4: text, number, money, badge/select).
// Keeps table rows clean as static text/money/StatusBadge at rest, reveals a subtle dashed frame and pencil affordance
// on hover/focus, and submits single-field edits to `PATCH {path}/_records/{resource}/{key}/_cell`.
import { useQueryClient } from "@tanstack/react-query";
import { Pencil } from "lucide-react";
import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import {
  Banner,
  Button,
  CopyButton,
  cx,
  Popover,
  SelectInput,
  StatusBadge,
  TextInput,
  useToast,
  type Tone,
} from "../../tino-ui";
import { isApiError } from "../../api/errors";
import { queryKeys, useApi } from "../../api/queries";
import { currencyUnit, formatMoney, formatNumber } from "../../format";
import {
  joinMoney,
  meaningfulBefore,
  moneyAmount,
  moneyText,
  positionAfter,
  splitMoney,
} from "../../form/money-input";
import { lowerFirst, retryAfterText } from "../../i18n";
import type {
  BadgeColumn,
  Color,
  Column,
  Locale,
  MoneyColumn,
  NumberColumn,
  Row,
  Scalar,
  TextColumn,
} from "../../schema";
import { isEmpty, type CellContext } from "./cell-props";
import { truncateGraphemes } from "./text-cell";

export type EditableColumn = TextColumn | NumberColumn | MoneyColumn | BadgeColumn;

const BADGE_TONE: Record<Color, Tone> = {
  success: "ok",
  warning: "warn",
  danger: "bad",
  info: "info",
  neutral: "off",
};

const NUMBER_MARKS = {
  vi: { group: ".", decimal: "," },
  en: { group: ",", decimal: "." },
} as const;

export function asInlineEditableColumn(column: Column, row: Row, ctx: CellContext): EditableColumn | null {
  if ((!ctx.resourceSlug && !ctx.onInlineCellSave) || row._can.trashed) return null;
  if (column.type !== "text" && column.type !== "number" && column.type !== "money" && column.type !== "badge") {
    return null;
  }
  if (!column.editable) return null;
  return row._can.editable_columns?.includes(column.name) ? column : null;
}

function formatNumberDraft(value: Scalar | undefined, locale: Locale): string {
  if (isEmpty(value)) return "";
  if (typeof value !== "number") return String(value);
  return new Intl.NumberFormat(locale === "vi" ? "vi-VN" : "en-US", { maximumFractionDigits: 20 }).format(value);
}

function parseNumberDraft(text: string, locale: Locale): Scalar {
  const trimmed = text.trim();
  if (trimmed === "") return null;
  if (!/\d/.test(trimmed)) return trimmed;
  const { group, decimal } = NUMBER_MARKS[locale];
  const n = Number(trimmed.split(group).join("").replace(decimal, "."));
  return Number.isFinite(n) ? n : trimmed;
}

function initialDraft(column: EditableColumn, value: Scalar | undefined, locale: Locale): string {
  if (column.type === "money") {
    return typeof value === "number" ? moneyText(value, locale, column.decimals ?? 0) : "";
  }
  if (column.type === "number") {
    return formatNumberDraft(value, locale);
  }
  return isEmpty(value) ? "" : String(value);
}

function visibleSummary(column: EditableColumn, value: Scalar | undefined, locale: Locale): string {
  if (isEmpty(value)) return "";
  switch (column.type) {
    case "text":
      return truncateGraphemes(String(value), column.limit).display;
    case "number": {
      if (typeof value !== "number") return String(value);
      const formatted = formatNumber(value, locale, column.decimals);
      return column.suffix ? `${formatted}\u00a0${column.suffix}` : formatted;
    }
    case "money":
      return typeof value === "number"
        ? formatMoney(value, column.currency, locale, column.decimals ?? 0)
        : String(value);
    case "badge": {
      const raw = String(value);
      return column.options.find((o) => o.value === raw)?.label ?? raw;
    }
  }
}

function renderTriggerDisplay(column: EditableColumn, value: Scalar | undefined, locale: Locale) {
  if (isEmpty(value)) {
    return (
      <span aria-hidden="true" className="text-ink-3">
        {"\u2014"}
      </span>
    );
  }
  switch (column.type) {
    case "text": {
      const full = String(value);
      const { display, truncated } = truncateGraphemes(full, column.limit);
      return (
        <span className="min-w-0 truncate" title={truncated ? full : undefined}>
          {display}
        </span>
      );
    }
    case "number":
      return <span className="tabular-nums">{visibleSummary(column, value, locale)}</span>;
    case "money":
      return <span className="tabular-nums">{visibleSummary(column, value, locale)}</span>;
    case "badge": {
      const raw = String(value);
      const opt = column.options.find((o) => o.value === raw);
      if (!opt) return <StatusBadge tone="off">{raw}</StatusBadge>;
      return <StatusBadge tone={BADGE_TONE[opt.color]}>{opt.label}</StatusBadge>;
    }
  }
}

export interface InlineEditPopoverProps {
  column: EditableColumn;
  value: Scalar | undefined;
  row: Row;
  ctx: CellContext;
}

interface InlineEditPopoverControlProps extends InlineEditPopoverProps {
  onSave: (nextValue: Scalar) => Promise<void>;
  onNotFound?: () => void;
  onConflictVersion?: (currentVersion: string) => void;
  onCancelAfterConflict?: () => void;
}

function InlineEditPopoverControl({
  column,
  value,
  ctx,
  onSave,
  onNotFound,
  onConflictVersion,
  onCancelAfterConflict,
}: InlineEditPopoverControlProps) {
  const toast = useToast();
  const controlId = useId();
  const errorId = `${controlId}-error`;
  const spec = column.editable!;
  const { locale, text: t } = ctx;

  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState(() => initialDraft(column, value, locale));
  const [error, setError] = useState<string | null>(null);
  const [conflictNotice, setConflictNotice] = useState<string | null>(null);
  const [hadConflict, setHadConflict] = useState(false);
  const [saving, setSaving] = useState(false);
  const caret = useRef<number | null>(null);

  const handleOpenChange = (next: boolean) => {
    if (next) {
      setDraft(initialDraft(column, value, locale));
      setError(null);
      setConflictNotice(null);
      setHadConflict(false);
    } else if (hadConflict) {
      setConflictNotice(null);
      setHadConflict(false);
      onCancelAfterConflict?.();
    }
    setOpen(next);
  };

  useEffect(() => {
    if (!open) return;
    const el = document.getElementById(controlId);
    if (el instanceof HTMLInputElement) {
      el.focus();
      el.select();
    } else if (el instanceof HTMLSelectElement) {
      el.focus();
    }
  }, [open, controlId]);

  useLayoutEffect(() => {
    if (!open || column.type !== "money" || caret.current === null) return;
    const el = document.getElementById(controlId);
    if (el instanceof HTMLInputElement && el === document.activeElement) {
      el.setSelectionRange(caret.current, caret.current);
    }
    caret.current = null;
  }, [draft, open, column.type, controlId]);

  const toSubmittedScalar = (): Scalar => {
    if (column.type === "money") {
      const trimmed = draft.trim();
      if (trimmed === "") return null;
      const decimals = column.decimals ?? 0;
      const parts = splitMoney(trimmed, locale, decimals, true);
      const amt = parts ? moneyAmount(parts, decimals) : null;
      return amt ?? trimmed;
    }
    if (column.type === "number") {
      return parseNumberDraft(draft, locale);
    }
    if (column.type === "badge") {
      return draft === "" ? null : draft;
    }
    const trimmed = draft.trim();
    return trimmed === "" ? null : trimmed;
  };

  const submit = async () => {
    if (saving) return;
    setSaving(true);
    setError(null);
    try {
      await onSave(toSubmittedScalar());
      setConflictNotice(null);
      setHadConflict(false);
      setOpen(false);
      toast({ tone: "ok", title: t.inlineEditSaved(column.label) });
    } catch (err) {
      if (isApiError(err, "unauthenticated") || isApiError(err, "user-changed")) return;
      if (isApiError(err, "conflict") && err.conflict) {
        onConflictVersion?.(err.conflict.current_version);
        const curData = err.conflict.current_data;
        const hasCol = Boolean(curData && Object.prototype.hasOwnProperty.call(curData, column.name));
        const serverDisplay = hasCol
          ? visibleSummary(column, curData![column.name] as Scalar | undefined, locale) || "\u2014"
          : t.conflictOutOfScope;
        setConflictNotice(t.conflictCellChanged(serverDisplay));
        setHadConflict(true);
      } else if (isApiError(err, "validation")) {
        const msg =
          err.fieldErrors[column.name]?.[0] ??
          err.fieldErrors.column?.[0] ??
          Object.values(err.fieldErrors)[0]?.[0] ??
          t.formInvalid;
        setError(msg);
      } else if (isApiError(err, "session-refreshed")) {
        setError(t.sessionRefreshed);
      } else if (isApiError(err, "forbidden")) {
        setError(t.inlineEditForbidden);
      } else if (isApiError(err, "not-found")) {
        setOpen(false);
        toast({ tone: "bad", title: t.notFoundTitle, text: t.notFoundText, duration: 0 });
        onNotFound?.();
      } else if (isApiError(err, "throttled")) {
        setError(retryAfterText(t, err.retryAfter));
      } else if (isApiError(err, "network")) {
        setError(t.networkErrorText);
      } else {
        setError(t.inlineEditFailed);
      }
    } finally {
      setSaving(false);
    }
  };

  const summary = visibleSummary(column, value, locale);
  const baseLabel = t.inlineEditTriggerLabel(column.label);
  // Include the visible cell text inside the accessible name so WCAG 2.5.3 (axe label-content-name-mismatch) holds
  // and screen readers announce both the column action and the current cell value.
  const triggerLabel = summary ? `${baseLabel}: ${summary}` : baseLabel;
  const isNumeric = column.type === "number" || column.type === "money";
  const hasCopyButton = column.type === "text" && Boolean(column.copyable) && !isEmpty(value);

  const renderControl = () => {
    const describedBy = error ? errorId : undefined;
    if (column.type === "money") {
      const decimals = column.decimals ?? 0;
      return (
        <TextInput
          id={controlId}
          aria-label={t.moneyLabel(column.label, column.currency)}
          aria-required={spec.required || undefined}
          aria-describedby={describedBy}
          inputMode="decimal"
          unit={currencyUnit(column.currency, locale)}
          className="tabular-nums"
          invalid={Boolean(error)}
          autoComplete="off"
          disabled={saving}
          value={draft}
          onChange={(e) => {
            const raw = e.target.value;
            const parts = splitMoney(raw, locale, decimals, true);
            if (!parts) return;
            const next = joinMoney(parts, locale);
            const at = e.target.selectionStart ?? raw.length;
            caret.current = positionAfter(next, meaningfulBefore(raw, at, locale), locale);
            setDraft(next);
            if (error) setError(null);
          }}
        />
      );
    }

    if (column.type === "number") {
      const allowed = locale === "vi" ? /^-?[\d.]*,?\d*$/ : /^-?[\d,]*\.?\d*$/;
      return (
        <TextInput
          id={controlId}
          aria-label={column.label}
          aria-required={spec.required || undefined}
          aria-describedby={describedBy}
          inputMode="decimal"
          unit={column.suffix}
          className="tabular-nums"
          invalid={Boolean(error)}
          autoComplete="off"
          disabled={saving}
          value={draft}
          onChange={(e) => {
            const next = e.target.value;
            if (!allowed.test(next)) return;
            setDraft(next);
            if (error) setError(null);
          }}
        />
      );
    }

    if (column.type === "badge") {
      const choices =
        spec.options && spec.options.length > 0
          ? spec.options
          : column.options.map((o) => ({ value: o.value, label: o.label }));
      const includeBlank = !spec.required || draft === "" || !choices.some((c) => c.value === draft);
      const selectOptions = includeBlank
        ? [{ value: "", label: t.selectPlaceholder }, ...choices]
        : [...choices];
      return (
        <SelectInput
          id={controlId}
          aria-label={column.label}
          aria-required={spec.required || undefined}
          aria-invalid={Boolean(error) || undefined}
          aria-describedby={describedBy}
          disabled={saving}
          options={selectOptions}
          value={draft}
          onChange={(e) => {
            setDraft(e.target.value);
            if (error) setError(null);
          }}
        />
      );
    }

    return (
      <TextInput
        id={controlId}
        aria-label={column.label}
        aria-required={spec.required || undefined}
        aria-describedby={describedBy}
        mono={column.mono}
        invalid={Boolean(error)}
        maxLength={spec.max_length}
        autoComplete="off"
        disabled={saving}
        value={draft}
        onChange={(e) => {
          setDraft(e.target.value);
          if (error) setError(null);
        }}
      />
    );
  };

  const popover = (
    <Popover
      label={triggerLabel}
      open={open}
      onOpenChange={handleOpenChange}
      placement={isNumeric ? "bottom-end" : "bottom-start"}
      triggerClassName={cx(
        "group/cell -my-1 inline-flex min-h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-dashed px-2 py-1 text-left transition-colors",
        hasCopyButton ? "-ml-2 min-w-0" : "-mx-2 max-w-[calc(100%+16px)]",
        isNumeric && "md:flex-row-reverse",
        open
          ? "border-brand-ink bg-brand-50/50"
          : "border-transparent hover:border-line-strong hover:bg-panel-2/70 focus-visible:border-line-strong",
      )}
      className="w-[min(288px,calc(100vw-24px))]"
      trigger={
        <>
          {renderTriggerDisplay(column, value, locale)}
          <Pencil
            aria-hidden="true"
            className={cx(
              "size-3.5 shrink-0 transition-opacity",
              open
                ? "text-brand-ink opacity-100"
                : "text-ink-3 opacity-0 group-hover/cell:opacity-100 group-focus-visible/cell:opacity-100",
            )}
            strokeWidth={2}
          />
        </>
      }
    >
      <form
        noValidate
        onClick={(e) => e.stopPropagation()}
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
        className="flex flex-col gap-3"
      >
        {conflictNotice && <Banner tone="warn" role="alert" title={conflictNotice} />}
        <div className="flex flex-col gap-1.5">
          <label htmlFor={controlId} className="block text-[13px] font-semibold text-ink">
            {column.label}
          </label>
          {renderControl()}
          {error && (
            <p id={errorId} role="alert" className="text-[12.5px] leading-normal text-bad">
              {error}
            </p>
          )}
        </div>
        <div className="flex items-center justify-end gap-2">
          <Button
            type="button"
            kind="secondary"
            size="sm"
            disabled={saving}
            onClick={() => handleOpenChange(false)}
          >
            {t.inlineEditCancel}
          </Button>
          <Button type="submit" kind="primary" size="sm" disabled={saving}>
            {t.inlineEditSave}
          </Button>
        </div>
      </form>
    </Popover>
  );

  if (hasCopyButton) {
    return (
      <span onClick={(e) => e.stopPropagation()} className="inline-flex max-w-full items-center gap-1">
        {popover}
        <CopyButton text={String(value)} label={t.copyValue(lowerFirst(column.label, locale))} />
      </span>
    );
  }

  return <span onClick={(e) => e.stopPropagation()}>{popover}</span>;
}

function ServerInlineEditPopover(props: InlineEditPopoverProps) {
  const api = useApi();
  const queryClient = useQueryClient();
  const resourceSlug = props.ctx.resourceSlug!;
  const [conflictOverride, setConflictOverride] = useState<{
    baseVersion: string | undefined;
    token: string;
  } | null>(null);
  const expectedVersion =
    conflictOverride && conflictOverride.baseVersion === props.row._version
      ? conflictOverride.token
      : props.row._version;

  const invalidateRows = () => {
    setConflictOverride(null);
    void queryClient.invalidateQueries({ queryKey: queryKeys.rowsOf(resourceSlug) });
  };

  const handleSave = async (nextValue: Scalar) => {
    await api.updateCell(resourceSlug, props.row._key, {
      column: props.column.name,
      value: nextValue,
      ...(expectedVersion ? { expected_version: expectedVersion } : {}),
    });
    setConflictOverride(null);
    await queryClient.invalidateQueries({ queryKey: queryKeys.rowsOf(resourceSlug) });
    void queryClient.invalidateQueries({ queryKey: queryKeys.schemas() });
  };

  return (
    <InlineEditPopoverControl
      {...props}
      onSave={handleSave}
      onNotFound={invalidateRows}
      onConflictVersion={(token) => setConflictOverride({ baseVersion: props.row._version, token })}
      onCancelAfterConflict={invalidateRows}
    />
  );
}

export function InlineEditPopover(props: InlineEditPopoverProps) {
  const offlineSave = props.ctx.onInlineCellSave;
  if (offlineSave) {
    return (
      <InlineEditPopoverControl
        {...props}
        onSave={async (nextValue) => {
          await offlineSave({ row: props.row, column: props.column.name, value: nextValue });
        }}
      />
    );
  }
  return <ServerInlineEditPopover {...props} />;
}
