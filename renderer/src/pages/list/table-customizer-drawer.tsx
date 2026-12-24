// Right-side "Tùy chỉnh bảng" Drawer (`schema/v1` 1.15):
// - Row density Segmented control (`Thoáng` / `Gọn`)
// - Drag-and-drop & keyboard-reorderable column list using `useReorderList` + `DragHandle` + `Switch`
// - Pinned (`locked_columns`) indicator preventing users from hiding all columns
// - Footer with "Đặt lại mặc định" before "Đóng"
import { RotateCcw } from "lucide-react";
import { useMemo } from "react";
import { useText } from "../../i18n";
import { DragHandle, ReorderLiveRegion } from "../../reorder/drag-handle";
import { useReorderList } from "../../reorder/use-reorder-list";
import type { Column } from "../../schema";
import { Button, Drawer, Segmented, Switch, Tag, cx, type DataTableDensity } from "../../tino-ui";

export interface TableCustomizerDrawerProps {
  open: boolean;
  onClose: () => void;
  columns: readonly Column[];
  hiddenSet: ReadonlySet<string>;
  lockedSet: ReadonlySet<string>;
  density: DataTableDensity;
  isCustomized: boolean;
  resetting: boolean;
  onDensityChange: (density: DataTableDensity) => void;
  onToggleColumn: (name: string, visible: boolean) => void;
  onReorderColumn: (fromIndex: number, toIndex: number) => void;
  onReset: () => void;
}

export function TableCustomizerDrawer({
  open,
  onClose,
  columns,
  hiddenSet,
  lockedSet,
  density,
  isCustomized,
  resetting,
  onDensityChange,
  onToggleColumn,
  onReorderColumn,
  onReset,
}: TableCustomizerDrawerProps) {
  const t = useText();
  const keys = useMemo(() => columns.map((c) => c.name), [columns]);
  const labels = useMemo(() => columns.map((c) => c.label), [columns]);

  const reorder = useReorderList({
    keys,
    labels,
    text: t,
    disabled: resetting || columns.length < 2,
    onCommit: onReorderColumn,
  });

  const densityOptions = useMemo<Array<[DataTableDensity, string]>>(
    () => [
      ["default", t.tableDensityDefault],
      ["compact", t.tableDensityCompact],
    ],
    [t.tableDensityDefault, t.tableDensityCompact],
  );

  const hasLocked = columns.some((c) => lockedSet.has(c.name));

  return (
    <Drawer
      open={open}
      onClose={onClose}
      size="md"
      title={t.tableCustomize}
      sub={t.tableCustomizeSub}
      footer={
        <>
          <Button
            kind="secondary"
            icon={<RotateCcw aria-hidden="true" className="size-4" strokeWidth={2} />}
            disabled={!isCustomized || resetting}
            onClick={onReset}
          >
            {t.tableResetPreferences}
          </Button>
          <Button onClick={onClose}>{t.tableCloseDrawer}</Button>
        </>
      }
    >
      <div className="space-y-6">
        <section aria-labelledby="table-customizer-density" className="space-y-2">
          <h3 id="table-customizer-density" className="text-[13px] font-semibold text-ink">
            {t.tableDensity}
          </h3>
          <Segmented
            value={density}
            options={densityOptions}
            onChange={onDensityChange}
            label={t.tableDensity}
          />
        </section>

        <section aria-labelledby="table-customizer-columns" className="space-y-2.5">
          <div>
            <h3 id="table-customizer-columns" className="text-[13px] font-semibold text-ink">
              {t.tableVisibleColumns}
            </h3>
            <p className="mt-0.5 text-[12px] text-ink-3">{t.tableVisibleColumnsHint}</p>
          </div>

          <ul className="divide-y divide-line overflow-hidden rounded-card border border-line bg-panel">
            {reorder.displayOrder.map((committedIdx, displayIdx) => {
              const col = columns[committedIdx];
              if (!col) return null;
              const locked = lockedSet.has(col.name);
              const visible = locked || !hiddenSet.has(col.name);
              const dragging = reorder.isDraggingKey(col.name);
              const dropPos = reorder.dropPositionAt(displayIdx);
              const handleProps = reorder.getHandleProps(col.name, displayIdx, committedIdx);

              return (
                <li
                  key={col.name}
                  ref={(el) => reorder.registerItemEl(col.name, el)}
                  className={cx(
                    "flex items-center gap-2 pr-3.5 pl-1 py-1.5 transition-colors",
                    dragging ? "bg-brand-50" : "bg-panel hover:bg-panel-2",
                    dropPos === "before" && "border-t-2 border-t-brand-ink",
                    dropPos === "after" && "border-b-2 border-b-brand-ink",
                  )}
                >
                  <DragHandle {...handleProps} />
                  <span className="min-w-0 flex-1 truncate text-[14px] font-medium text-ink">
                    {col.label}
                  </span>
                  {locked && <Tag>{t.tableLockedColumn}</Tag>}
                  <Switch
                    checked={visible}
                    disabled={locked || resetting}
                    label={t.tableToggleColumn(col.label)}
                    onChange={(nextVisible) => onToggleColumn(col.name, nextVisible)}
                  />
                </li>
              );
            })}
          </ul>

          {hasLocked && <p className="text-[12px] text-ink-3">{t.tableLockedColumnHint}</p>}
          <ReorderLiveRegion message={reorder.announcement} />
        </section>
      </div>
    </Drawer>
  );
}
