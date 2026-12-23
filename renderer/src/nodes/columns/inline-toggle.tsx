// `toggle` column with `editable` on a row that may be edited: the switch saves as soon as it is pressed. While the
// request runs it shows the new state, says it is busy and ignores presses; when the server refuses, it goes back to
// the stored state and a toast says why.
import { useState } from "react";
import { Switch, useToast } from "../../tino-ui";
import { isApiError } from "../../api/errors";
import type { Row, Scalar, ToggleColumn } from "../../schema";
import { cellErrorText, useCellSave } from "./cell-save";
import type { CellContext, CellProps } from "./cell-props";
import { isOn } from "./toggle-cell";

export function asInlineToggle(column: ToggleColumn, row: Row, ctx: CellContext): boolean {
  return Boolean(
    column.editable &&
      (ctx.resourceSlug || ctx.onInlineCellSave) &&
      !row._can.trashed &&
      row._can.editable_columns?.includes(column.name),
  );
}

interface ControlProps extends CellProps<ToggleColumn> {
  onSave: (value: Scalar) => Promise<void>;
  /** The record changed or is gone on the server: load the rows again. */
  onStale?: () => void;
}

function InlineToggleControl({ column, value, ctx, onSave, onStale }: ControlProps) {
  const toast = useToast();
  const t = ctx.text;
  const [pending, setPending] = useState<boolean | null>(null);
  const stored = isOn(value);

  const press = async (next: boolean) => {
    if (pending !== null) return;
    setPending(next);
    try {
      await onSave(next);
      toast({ tone: "ok", title: t.inlineEditSaved(column.label) });
    } catch (err) {
      if (isApiError(err, "unauthenticated") || isApiError(err, "user-changed")) return;
      if (isApiError(err, "conflict") && err.conflict) {
        const current = err.conflict.current_data?.[column.name];
        const display = typeof current === "boolean" ? (current ? t.valueYes : t.valueNo) : t.conflictOutOfScope;
        toast({ tone: "bad", title: t.conflictCellChanged(display), duration: 0 });
        onStale?.();
      } else if (isApiError(err, "not-found")) {
        toast({ tone: "bad", title: t.notFoundTitle, text: t.notFoundText, duration: 0 });
        onStale?.();
      } else {
        toast({ tone: "bad", title: cellErrorText(err, column.name, t) });
      }
    } finally {
      setPending(null);
    }
  };

  const busy = pending !== null;
  return (
    // The press belongs to the switch, never to the row that opens the record.
    <span onClick={(e) => e.stopPropagation()} className="inline-flex align-middle">
      {/* aria-disabled, not disabled: the focus stays on the switch while it saves. */}
      <Switch
        checked={pending ?? stored}
        onChange={(next) => void press(next)}
        label={column.label}
        aria-disabled={busy || undefined}
        aria-busy={busy || undefined}
        className={busy ? "cursor-progress opacity-60" : undefined}
      />
    </span>
  );
}

function ServerInlineToggle(props: CellProps<ToggleColumn>) {
  const { save, refresh } = useCellSave(props.ctx.resourceSlug!, props.row, props.column.name);
  return <InlineToggleControl {...props} onSave={save} onStale={refresh} />;
}

export function InlineToggle(props: CellProps<ToggleColumn>) {
  const offlineSave = props.ctx.onInlineCellSave;
  if (!offlineSave) return <ServerInlineToggle {...props} />;
  return (
    <InlineToggleControl
      {...props}
      onSave={async (value) => {
        await offlineSave({ row: props.row, column: props.column.name, value });
      }}
    />
  );
}
