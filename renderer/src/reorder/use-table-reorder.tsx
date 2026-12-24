// Shared table reordering helper for ListPage and RelationTable (`Table.reorderable`):
// - Evaluates the 4 eligibility conditions (no search, no filter value, no sort, all rows on one page and ≤ 200).
// - Builds the prepended DragHandle column (omitting handles on rows without `_can.update`), row menu "Move up" /
//   "Move down" items, optimistic row swapping, single in-flight `POST _reorder` lock, 204 refetch, and 422/403/
//   network rollback with server error toast.
import { ArrowDown, ArrowUp, GripVertical } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useToast, type Column as TableColumn, type MenuItem, type TableState } from "../tino-ui";
import { isApiError } from "../api/errors";
import { retryAfterText, type Text } from "../i18n";
import type { Row } from "../schema";
import { DragHandle } from "./drag-handle";
import { arrayMove, useReorderList } from "./use-reorder-list";

export const TABLE_REORDER_MAX = 200;

export const REORDER_TABLE_WRAPPER_CLASS =
  "[&_tr:has([data-reorder-dragging='true'])]:bg-brand-50 [&_tr:has([data-reorder-dragging='true'])]:ring-2 [&_tr:has([data-reorder-dragging='true'])]:ring-inset [&_tr:has([data-reorder-dragging='true'])]:ring-brand-ink [&_tr:has([data-reorder-drop='before'])]:shadow-[inset_0_2px_0_0_var(--color-brand)] [&_tr:has([data-reorder-drop='after'])]:shadow-[inset_0_-2px_0_0_var(--color-brand)]";

export type TableReorderStatus =
  | { status: "off" }
  | { status: "ready" }
  | { status: "blocked"; reason: "filters" | "too_many" | "paginated" };

export interface TableReorderConditionInput {
  reorderable: boolean;
  q: string;
  filters: Readonly<Record<string, string>>;
  trashed?: string;
  hasRules?: boolean;
  sort: TableState["sort"];
  total: number | undefined;
  visibleCount: number;
  page: number;
}

export function getTableReorderStatus(input: TableReorderConditionInput): TableReorderStatus {
  if (!input.reorderable) return { status: "off" };
  const hasSearch = input.q.trim() !== "";
  const hasFilter =
    Object.values(input.filters).some((v) => v !== "") ||
    Boolean(input.trashed) ||
    Boolean(input.hasRules);
  const hasSort = input.sort !== null;
  if (hasSearch || hasFilter || hasSort) {
    return { status: "blocked", reason: "filters" };
  }
  if (input.total === undefined) return { status: "off" };
  if (input.total > TABLE_REORDER_MAX) {
    return { status: "blocked", reason: "too_many" };
  }
  if (input.page > 1 || input.total > input.visibleCount) {
    return { status: "blocked", reason: "paginated" };
  }
  return { status: "ready" };
}

export function reorderHintForStatus(status: TableReorderStatus, text: Text): string | undefined {
  if (status.status !== "blocked") return undefined;
  switch (status.reason) {
    case "too_many":
      return text.reorderHintTooMany;
    case "paginated":
      return text.reorderHintPaginated;
    case "filters":
      return text.reorderHintClearFilters;
  }
}

export function ReorderBlockedHint({ text }: { text: string }) {
  return (
    <p className="flex items-center gap-2 text-[13px] text-ink-3">
      <GripVertical aria-hidden="true" className="size-4 shrink-0" strokeWidth={2} />
      <span>{text}</span>
    </p>
  );
}

export interface UseTableReorderOptions {
  status: TableReorderStatus;
  rows: readonly Row[];
  rowLabel: (row: Row) => string;
  text: Text;
  onPersist: (keys: string[]) => Promise<void>;
  onRefresh: () => Promise<void>;
}

export function useTableReorder({
  status,
  rows,
  rowLabel,
  text,
  onPersist,
  onRefresh,
}: UseTableReorderOptions) {
  const toast = useToast();
  const [optimisticRows, setOptimisticRows] = useState<readonly Row[] | null>(null);
  const [saving, setSaving] = useState(false);
  const inFlightRef = useRef(false);

  const enabled = status.status === "ready";
  const baseRows = enabled && optimisticRows !== null ? optimisticRows : rows;

  const baseRowsRef = useRef(baseRows);
  useEffect(() => {
    baseRowsRef.current = baseRows;
  }, [baseRows]);

  const commitOrder = useCallback(
    (fromIndex: number, toIndex: number) => {
      if (!enabled || inFlightRef.current || fromIndex === toIndex) return;
      const snapshot = baseRowsRef.current;
      if (fromIndex < 0 || toIndex < 0 || fromIndex >= snapshot.length || toIndex >= snapshot.length) return;

      const reordered = arrayMove(snapshot, fromIndex, toIndex);
      baseRowsRef.current = reordered;
      inFlightRef.current = true;
      setSaving(true);
      setOptimisticRows(reordered);

      const allKeys = reordered.map((r) => r._key);
      void onPersist(allKeys)
        .then(async () => {
          await onRefresh();
          setOptimisticRows(null);
        })
        .catch((err: unknown) => {
          setOptimisticRows(null);
          if (isApiError(err, "unauthenticated") || isApiError(err, "user-changed")) return;
          const detail = isApiError(err, "validation")
            ? (err.fieldErrors.keys?.[0] ?? Object.values(err.fieldErrors).flat().find(Boolean) ?? text.reorderFailed)
            : isApiError(err, "forbidden")
              ? text.reorderForbidden
              : isApiError(err, "session-refreshed")
                ? text.sessionRefreshed
                : isApiError(err, "not-found")
                  ? text.notFoundText
                  : isApiError(err, "throttled")
                    ? retryAfterText(text, err.retryAfter)
                    : isApiError(err, "network")
                      ? text.networkErrorText
                      : text.serverErrorText;
          toast({ tone: "bad", title: text.reorderFailed, text: (isApiError(err, "conflict") && err.detail) || detail, duration: 0 });
        })
        .finally(() => {
          inFlightRef.current = false;
          setSaving(false);
        });
    },
    [enabled, onPersist, onRefresh, text, toast],
  );

  const keys = useMemo(() => baseRows.map((r) => r._key), [baseRows]);
  const labels = useMemo(() => baseRows.map(rowLabel), [baseRows, rowLabel]);
  const canDrag = useCallback(
    (index: number) => {
      const row = baseRows[index];
      return Boolean(row && row._can.update && !row._can.trashed);
    },
    [baseRows],
  );

  const controller = useReorderList({
    keys,
    labels,
    text,
    canDrag,
    disabled: !enabled || saving,
    onCommit: commitOrder,
  });

  const displayRows = useMemo(
    () => (enabled ? controller.displayOrder.map((idx) => baseRows[idx]!).filter(Boolean) : [...rows]),
    [enabled, controller.displayOrder, baseRows, rows],
  );

  const committedIndexByKey = useMemo(() => new Map(baseRows.map((r, i) => [r._key, i])), [baseRows]);
  const displayIndexByKey = useMemo(() => new Map(displayRows.map((r, i) => [r._key, i])), [displayRows]);

  const decorateColumns = useCallback(
    (baseColumns: TableColumn<Row>[]): TableColumn<Row>[] => {
      if (!enabled) return baseColumns;
      const handleCol: TableColumn<Row> = {
        key: "__reorder",
        header: <span className="sr-only">{text.reorderColumnLabel}</span>,
        width: "52px",
        align: "center",
        cardLabel: false,
        cell: (row) => {
          const displayIndex = displayIndexByKey.get(row._key) ?? 0;
          const committedIndex = committedIndexByKey.get(row._key) ?? 0;
          const dragging = controller.isDraggingKey(row._key);
          const dropPos = controller.dropPositionAt(displayIndex);
          return (
            <div
              ref={(el) => controller.registerItemEl(row._key, el?.closest("tr") ?? el)}
              data-reorder-dragging={dragging ? "true" : undefined}
              data-reorder-drop={dropPos ?? undefined}
              className="inline-flex items-center justify-center"
            >
              {row._can.update && !row._can.trashed ? (
                <DragHandle {...controller.getHandleProps(row._key, displayIndex, committedIndex)} />
              ) : null}
            </div>
          );
        },
      };

      const [first, ...rest] = baseColumns;
      if (!first) return [handleCol];
      const baseCell = first.cell;
      const styledFirst: TableColumn<Row> = {
        ...first,
        wrap: first.wrap ?? true,
        cell:
          first.mono || first.numeric
            ? baseCell
            : (row) => <span className="text-[15px] font-semibold text-ink">{baseCell(row)}</span>,
      };
      return [handleCol, styledFirst, ...rest];
    },
    [committedIndexByKey, controller, displayIndexByKey, enabled, text.reorderColumnLabel],
  );

  const rowMoveMenuItems = useCallback(
    (row: Row): MenuItem[] => {
      if (!enabled || !row._can.update || row._can.trashed) return [];
      const idx = committedIndexByKey.get(row._key);
      if (idx === undefined) return [];
      return [
        {
          key: "reorder-up",
          label: text.repeaterMoveUpShort,
          icon: <ArrowUp aria-hidden="true" className="size-4 shrink-0" strokeWidth={2} />,
          disabled: saving || idx <= 0,
          onSelect: () => controller.moveByButton(idx, -1),
        },
        {
          key: "reorder-down",
          label: text.repeaterMoveDownShort,
          icon: <ArrowDown aria-hidden="true" className="size-4 shrink-0" strokeWidth={2} />,
          disabled: saving || idx >= baseRows.length - 1,
          onSelect: () => controller.moveByButton(idx, 1),
        },
      ];
    },
    [baseRows.length, committedIndexByKey, controller, enabled, saving, text.repeaterMoveDownShort, text.repeaterMoveUpShort],
  );

  const hintText = reorderHintForStatus(status, text);

  return {
    enabled,
    saving,
    displayRows,
    announcement: controller.announcement,
    hintText,
    decorateColumns,
    rowMoveMenuItems,
  };
}
