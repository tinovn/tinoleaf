// `repeater` field (schema v1.8): editable list of cards following DS `soan-thao` pattern.
// Supports up to 2 nesting levels (level 2 styled one step more compact), per-item `visible_when` & `disabled_when`
// over sibling fields + `item_key` + `lock_field`, pointer & keyboard reordering via shared `useReorderList`,
// move up/down buttons, cloning (without `item_key`, lock false), confirmed deletion when populated, collapse/expand
// with automatic expansion on dotted validation errors, and stable WeakMap React keys never sent to the server.
import { ArrowDown, ArrowUp, ChevronDown, Copy, Lock, Plus, Trash2 } from "lucide-react";
import { useCallback, useId, useMemo, useState } from "react";
import { Button, ConfirmDialog, StatusBadge, cx, FOCUS_RING } from "../../tino-ui";
import { resolveFieldStates } from "../../form/field-condition";
import {
  asRepeaterItems,
  clearDependentFields,
  cloneRepeaterItem,
  createEmptyRepeaterItem,
  getItemUid,
  hasLockedDescendant,
  isItemDirectlyLocked,
  itemHasData,
  itemScopeValues,
  REPEATER_DEFAULT_MAX_ITEMS,
  serializeVisibleRepeaterItem,
  transferItemUid,
} from "../../form/repeater-utils";
import { formatNumber } from "../../format";
import { DragHandle, ReorderLiveRegion } from "../../reorder/drag-handle";
import { arrayMove, useReorderList } from "../../reorder/use-reorder-list";
import {
  isKnownField,
  type Field,
  type FieldValue,
  type RepeaterField as RepeaterFieldNode,
  type RepeaterItem,
  type UnknownNode,
} from "../../schema";
import { UnsupportedNode } from "../unsupported-node";
import type { FieldContext, FieldIds, FieldProps } from "./field-props";
import { StaticFieldNode } from "./static-field-node";

type GridCols = 1 | 2 | 3 | 4;

const REPEATER_GRID_COLS: Record<GridCols, string> = {
  1: "flex flex-col gap-3.5",
  2: "grid grid-cols-1 gap-x-4 gap-y-3.5 md:grid-cols-2 [&>*]:min-w-0",
  3: "grid grid-cols-1 gap-x-4 gap-y-3.5 md:grid-cols-2 lg:grid-cols-3 [&>*]:min-w-0",
  4: "grid grid-cols-1 gap-x-4 gap-y-3.5 md:grid-cols-2 lg:grid-cols-4 [&>*]:min-w-0",
};

function isFullSubField(field: Field | UnknownNode): boolean {
  if (!isKnownField(field)) return true;
  if (field.span === "full") return true;
  if (typeof field.span === "number") return false;
  return (
    field.type === "repeater" ||
    field.type === "textarea" ||
    field.type === "toggle" ||
    field.type === "checkbox_list" ||
    field.type === "tags" ||
    (field.type === "radio" && Boolean(field.cards))
  );
}

function subSpanClass(field: Field | UnknownNode, cols: GridCols): string | undefined {
  if (cols === 1) return undefined;
  if (isFullSubField(field)) return "col-span-full min-w-0";
  if (!isKnownField(field) || typeof field.span !== "number") return undefined;
  const span = Math.min(Math.max(field.span, 1), cols);
  if (span === 1) return undefined;
  if (span >= cols) return "col-span-full min-w-0";
  if (span === 2) return "md:col-span-2 lg:col-span-2 min-w-0";
  if (span === 3) return "md:col-span-2 lg:col-span-3 min-w-0";
  return "col-span-full min-w-0";
}

function resolveItemTitle(
  field: RepeaterFieldNode,
  item: RepeaterItem,
  displayIndex: number,
  ctx: FieldContext,
): string {
  if (field.item_label) {
    const raw = item[field.item_label];
    if (typeof raw === "string" && raw.trim() !== "") {
      const targetSub = field.fields.find((sf) => sf.name === field.item_label);
      if (targetSub && (targetSub.type === "select" || targetSub.type === "radio") && targetSub.options) {
        const match = targetSub.options.find((opt) => opt.value === raw);
        if (match) return match.label;
      }
      return raw.trim();
    }
    if (typeof raw === "number" && Number.isFinite(raw)) {
      return formatNumber(raw, ctx.locale);
    }
  }
  return ctx.text.repeaterItemDefault(displayIndex + 1);
}

export interface RepeaterFieldProps extends FieldProps<RepeaterFieldNode> {
  /** Dotted path prefix for this Repeater (defaults to `field.name`; nested repeaters pass `parent.0.child`). */
  fieldPath?: string;
  /** Nesting depth (0 = outer repeater, 1 = inner repeater rendered more compactly). */
  depth?: number;
}

export function RepeaterField({
  field,
  value,
  onChange,
  onBlur,
  error,
  ids,
  ctx,
  fieldPath,
  depth = 0,
}: RepeaterFieldProps) {
  const localId = useId();
  const pathPrefix = fieldPath ?? field.name;
  const optionsPrefix = ctx.optionsPathPrefix ? `${ctx.optionsPathPrefix}.${field.name}` : field.name;
  const nested = depth > 0;
  const isDisabled = Boolean(field.disabled);
  const items = useMemo(() => (Array.isArray(value) ? value : []), [value]);
  const minItems = field.min_items ?? 0;
  const maxItems = field.max_items ?? REPEATER_DEFAULT_MAX_ITEMS;
  const cols: GridCols = field.columns ?? 1;
  const errorRevision = ctx.repeater?.errorRevision ?? 0;

  // Maps item client UID → errorRevision when the user collapsed it; any newer error auto-expands synchronously.
  const [collapsedAt, setCollapsedAt] = useState<ReadonlyMap<string, number>>(() => new Map());
  const [pendingDelete, setPendingDelete] = useState<{ uid: string; label: string } | null>(null);

  const idsOfPath = useCallback(
    (path: string): FieldIds =>
      ctx.repeater
        ? ctx.repeater.idsOfPath(path)
        : { control: `${localId}-c-${path}`, hint: `${localId}-h-${path}`, error: `${localId}-e-${path}` },
    [ctx.repeater, localId],
  );

  const keys = useMemo(() => items.map((item) => getItemUid(item)), [items]);
  const labels = useMemo(
    () => items.map((item, idx) => resolveItemTitle(field, item, idx, ctx)),
    [field, items, ctx],
  );

  const handleReorderCommit = useCallback(
    (fromIndex: number, toIndex: number) => {
      if (isDisabled || fromIndex === toIndex) return;
      onChange(arrayMove(items, fromIndex, toIndex));
    },
    [isDisabled, items, onChange],
  );

  const reorder = useReorderList({
    keys,
    labels,
    text: ctx.text,
    disabled: isDisabled || !field.reorderable,
    onCommit: handleReorderCommit,
  });

  const handleAdd = () => {
    if (isDisabled || items.length >= maxItems) return;
    onChange([...items, createEmptyRepeaterItem(field)]);
  };

  const handleClone = (committedIndex: number) => {
    if (isDisabled || !field.cloneable || items.length >= maxItems) return;
    const source = items[committedIndex];
    if (!source) return;
    const cloned = cloneRepeaterItem(field, source);
    const next = [...items];
    next.splice(committedIndex + 1, 0, cloned);
    onChange(next);
  };

  const removeByUid = (uid: string) => {
    if (isDisabled) return;
    const next = items.filter((item) => getItemUid(item) !== uid);
    if (next.length === items.length) return;
    onChange(next);
  };

  const requestDelete = (committedIndex: number, title: string) => {
    if (isDisabled) return;
    const item = items[committedIndex];
    if (!item) return;
    const uid = getItemUid(item);
    if (itemHasData(field, item)) {
      setPendingDelete({ uid, label: title });
    } else {
      removeByUid(uid);
    }
  };

  const handleSubFieldChange = (committedIndex: number, subName: string, nextValue: FieldValue) => {
    if (isDisabled) return;
    const current = items[committedIndex];
    if (!current) return;
    const rawNext: RepeaterItem = { ...current, [subName]: nextValue };
    const { values: cleaned } = clearDependentFields(field.fields, current, rawNext, (values) =>
      itemScopeValues(field, values as RepeaterItem),
    );
    const updated = transferItemUid(current, cleaned);
    onChange(items.map((entry, idx) => (idx === committedIndex ? updated : entry)));
  };

  const toggleCollapse = (uid: string, currentlyCollapsed: boolean) => {
    setCollapsedAt((prev) => {
      const next = new Map(prev);
      if (currentlyCollapsed) next.delete(uid);
      else next.set(uid, errorRevision);
      return next;
    });
  };

  const headingId = `${ids.control}-heading`;
  const repeaterError = ctx.repeater ? ctx.repeater.errorOf(pathPrefix) : error;
  const describedBy = [field.hint ? ids.hint : null, repeaterError ? ids.error : null].filter(Boolean).join(" ") || undefined;

  return (
    <div
      id={ids.control}
      role="group"
      aria-labelledby={headingId}
      aria-describedby={describedBy}
      className={cx("flex min-w-0 flex-col", nested ? "gap-2.5" : "gap-3")}
    >
      <div className="flex flex-col gap-1">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span
            id={headingId}
            className={cx("font-semibold text-ink", nested ? "text-[13.5px]" : "text-sm")}
          >
            {field.label}
          </span>
        </div>
        {repeaterError && (
          <p id={ids.error} className="text-[13px] leading-normal text-bad">
            {repeaterError}
          </p>
        )}
        {field.hint && (
          <p id={ids.hint} className="max-w-[72ch] text-[12.5px] leading-normal text-ink-3">
            {field.hint}
          </p>
        )}
      </div>

      {items.length > 0 && (
        <div className={cx("flex min-w-0 flex-col", nested ? "gap-2.5" : "gap-3")}>
          {reorder.displayOrder.map((committedIndex, displayIndex) => {
            const item = items[committedIndex]!;
            const uid = getItemUid(item);
            const itemPath = `${pathPrefix}.${committedIndex}`;
            const title = resolveItemTitle(field, item, displayIndex, ctx);
            const directlyLocked = isItemDirectlyLocked(field, item);
            const lockedDescendant = hasLockedDescendant(field, item);
            const showDelete = !isDisabled && !directlyLocked && !lockedDescendant && items.length > minItems;
            const hasItemError = ctx.repeater?.hasErrorUnder(itemPath) ?? false;
            const collapsedRev = collapsedAt.get(uid);
            const isCollapsed =
              Boolean(field.collapsible) &&
              collapsedRev !== undefined &&
              !(hasItemError && errorRevision > collapsedRev);
            const bodyId = `${localId}-body-${uid}`;
            const dragging = reorder.isDraggingKey(uid);
            const dropPos = reorder.dropPositionAt(displayIndex);
            const scope = itemScopeValues(field, item);
            const {
              visible: subVisible,
              disabled: subDisabled,
              effectiveValues: subEffectiveValues,
            } = resolveFieldStates(field.fields, scope);
            const itemIndex: readonly [number] | readonly [number, number] = ctx.repeaterItemIndex
              ? [ctx.repeaterItemIndex[0], committedIndex]
              : [committedIndex];
            const itemCtx: FieldContext = {
              ...ctx,
              scopeValues: subEffectiveValues,
              optionsPathPrefix: optionsPrefix,
              repeaterItem: serializeVisibleRepeaterItem(field, item),
              repeaterItemIndex: itemIndex,
            };
            const itemError = ctx.repeater?.errorOf(itemPath);

            const subFieldNodes = (field.fields as ReadonlyArray<Field | UnknownNode>)
              .map((sf, sfIdx) => {
                if (!isKnownField(sf)) {
                  return (
                    <div key={`unknown-${sfIdx}`} className="col-span-full min-w-0">
                      <UnsupportedNode type={String(sf.type)} where="field" />
                    </div>
                  );
                }
                if (!subVisible.has(sf.name)) return null;
                const subPath = `${itemPath}.${sf.name}`;
                const subIds = idsOfPath(subPath);
                const subErr = ctx.repeater?.errorOf(subPath);
                const resolvedDisabled = isDisabled || subDisabled.has(sf.name);
                const spanCls = subSpanClass(sf, cols);

                const control =
                  sf.type === "repeater" ? (
                    <RepeaterField
                      field={resolvedDisabled === Boolean(sf.disabled) ? sf : { ...sf, disabled: resolvedDisabled }}
                      value={asRepeaterItems(item[sf.name])}
                      onChange={(nextChild) => handleSubFieldChange(committedIndex, sf.name, nextChild)}
                      onBlur={() => (ctx.repeater ? ctx.repeater.onBlurPath(subPath) : onBlur())}
                      error={subErr}
                      ids={subIds}
                      ctx={itemCtx}
                      fieldPath={subPath}
                      depth={depth + 1}
                    />
                  ) : (
                    <StaticFieldNode
                      field={sf}
                      value={item[sf.name] ?? null}
                      onChange={(nextVal) => handleSubFieldChange(committedIndex, sf.name, nextVal)}
                      onBlur={() => (ctx.repeater ? ctx.repeater.onBlurPath(subPath) : onBlur())}
                      error={subErr}
                      disabled={resolvedDisabled}
                      ids={subIds}
                      ctx={itemCtx}
                    />
                  );

                return spanCls ? (
                  <div key={sf.name} className={spanCls}>
                    {control}
                  </div>
                ) : (
                  <div key={sf.name} className="min-w-0">
                    {control}
                  </div>
                );
              })
              .filter((node) => node !== null);

            return (
              <div key={uid} className="min-w-0">
                {dropPos === "before" && <div aria-hidden="true" className="mb-1.5 h-1 rounded-full bg-brand" />}
                <div
                  ref={(el) => reorder.registerItemEl(uid, el)}
                  data-repeater-item={uid}
                  data-reorder-dragging={dragging ? "true" : undefined}
                  className={cx(
                    "min-w-0 overflow-hidden rounded-tile border transition-shadow",
                    nested ? "bg-panel-2/60" : "bg-panel shadow-ctl",
                    dragging
                      ? "border-brand-ink bg-brand-50/40 ring-2 ring-brand-ink shadow-pop"
                      : "border-line",
                  )}
                >
                  <div
                    className={cx(
                      "flex min-w-0 flex-wrap items-center gap-1.5",
                      nested ? "bg-panel-3/50 px-2 py-1" : "bg-panel-2/70 px-2 py-1.5",
                      !isCollapsed && "border-b border-line",
                    )}
                  >
                    <div className="flex min-w-0 flex-1 basis-60 items-center gap-1.5">
                      {field.reorderable && (
                        <DragHandle {...reorder.getHandleProps(uid, displayIndex, committedIndex)} />
                      )}
                      {field.collapsible && (
                        <button
                          type="button"
                          aria-expanded={!isCollapsed}
                          aria-controls={bodyId}
                          aria-label={isCollapsed ? ctx.text.repeaterExpand(title) : ctx.text.repeaterCollapse(title)}
                          onClick={() => toggleCollapse(uid, isCollapsed)}
                          className={cx(
                            "inline-grid size-8 shrink-0 place-items-center rounded-tile text-ink-2 transition-colors hover:bg-panel-3 hover:text-ink",
                            FOCUS_RING,
                          )}
                        >
                          <ChevronDown
                            aria-hidden="true"
                            className={cx("size-4 transition-transform duration-200", !isCollapsed && "rotate-180")}
                            strokeWidth={2}
                          />
                        </button>
                      )}
                      <span
                        className={cx(
                          "min-w-0 flex-1 truncate font-semibold text-ink",
                          !field.reorderable && !field.collapsible && "pl-2",
                          nested ? "text-[13.5px]" : "text-sm",
                        )}
                      >
                        {title}
                      </span>
                      {directlyLocked && (
                        <StatusBadge tone="off" dot={false}>
                          <Lock aria-hidden="true" className="size-3 shrink-0" strokeWidth={2} />
                          {ctx.text.repeaterLocked}
                        </StatusBadge>
                      )}
                    </div>

                    <div className="ml-auto flex shrink-0 items-center gap-1">
                      {field.reorderable && (
                        <>
                          <button
                            type="button"
                            aria-label={ctx.text.repeaterMoveUp(title)}
                            title={ctx.text.repeaterMoveUpShort}
                            disabled={isDisabled || displayIndex === 0}
                            onClick={() => reorder.moveByButton(committedIndex, -1)}
                            className={cx(
                              "inline-grid size-8 place-items-center rounded-tile text-ink-2 transition-colors hover:bg-panel-3 hover:text-ink disabled:cursor-not-allowed disabled:text-ink-4 disabled:hover:bg-transparent",
                              FOCUS_RING,
                            )}
                          >
                            <ArrowUp aria-hidden="true" className="size-4" strokeWidth={2} />
                          </button>
                          <button
                            type="button"
                            aria-label={ctx.text.repeaterMoveDown(title)}
                            title={ctx.text.repeaterMoveDownShort}
                            disabled={isDisabled || displayIndex === items.length - 1}
                            onClick={() => reorder.moveByButton(committedIndex, 1)}
                            className={cx(
                              "inline-grid size-8 place-items-center rounded-tile text-ink-2 transition-colors hover:bg-panel-3 hover:text-ink disabled:cursor-not-allowed disabled:text-ink-4 disabled:hover:bg-transparent",
                              FOCUS_RING,
                            )}
                          >
                            <ArrowDown aria-hidden="true" className="size-4" strokeWidth={2} />
                          </button>
                        </>
                      )}
                      {field.cloneable && (
                        <button
                          type="button"
                          aria-label={ctx.text.repeaterClone(title)}
                          title={ctx.text.repeaterCloneShort}
                          disabled={isDisabled || items.length >= maxItems}
                          onClick={() => handleClone(committedIndex)}
                          className={cx(
                            "inline-grid size-8 place-items-center rounded-tile text-ink-2 transition-colors hover:bg-panel-3 hover:text-ink disabled:cursor-not-allowed disabled:text-ink-4 disabled:hover:bg-transparent",
                            FOCUS_RING,
                          )}
                        >
                          <Copy aria-hidden="true" className="size-4" strokeWidth={2} />
                        </button>
                      )}
                      {showDelete && (
                        <button
                          type="button"
                          aria-label={ctx.text.repeaterDelete(title)}
                          title={ctx.text.delete}
                          onClick={() => requestDelete(committedIndex, title)}
                          className={cx(
                            "inline-grid size-8 place-items-center rounded-tile text-ink-2 transition-colors hover:bg-bad-bg hover:text-bad",
                            FOCUS_RING,
                          )}
                        >
                          <Trash2 aria-hidden="true" className="size-4" strokeWidth={2} />
                        </button>
                      )}
                    </div>
                  </div>

                  <div
                    id={bodyId}
                    hidden={isCollapsed}
                    className={cx("min-w-0", nested ? "p-3" : "p-4 max-sm:p-3")}
                  >
                    {!isCollapsed && (
                      <>
                        {itemError && (
                          <p className="mb-3 text-[13px] leading-normal text-bad">{itemError}</p>
                        )}
                        <div className={REPEATER_GRID_COLS[cols]}>{subFieldNodes}</div>
                      </>
                    )}
                  </div>
                </div>
                {dropPos === "after" && <div aria-hidden="true" className="mt-1.5 h-1 rounded-full bg-brand" />}
              </div>
            );
          })}
        </div>
      )}

      <div>
        <Button
          kind="secondary"
          size={nested ? "sm" : "md"}
          disabled={isDisabled || items.length >= maxItems}
          icon={<Plus aria-hidden="true" className="size-4" strokeWidth={2.2} />}
          onClick={handleAdd}
        >
          {field.add_label ?? ctx.text.repeaterAdd}
        </Button>
      </div>

      <ReorderLiveRegion message={reorder.announcement} />

      <ConfirmDialog
        open={pendingDelete !== null}
        onClose={() => setPendingDelete(null)}
        tone="danger"
        title={pendingDelete ? ctx.text.repeaterDeleteTitle(pendingDelete.label) : ""}
        description={ctx.text.repeaterDeleteText}
        confirmLabel={ctx.text.delete}
        cancelLabel={ctx.text.formCancel}
        onConfirm={() => {
          if (pendingDelete) removeByUid(pendingDelete.uid);
          setPendingDelete(null);
        }}
      />
    </div>
  );
}
