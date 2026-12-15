// Schema column → tino-ui DataTable column. Columns of an unknown type are left out (http-contract.md §1); the
// list page reports them with UnsupportedNode.
import type { Column as TableColumn } from "../../tino-ui";
import { isKnownColumn, type Column, type Row, type UnknownNode } from "../../schema";
import { BadgeCell } from "./badge-cell";
import { cellValue, isEmpty, type CellContext } from "./cell-props";
import { DateCell } from "./date-cell";
import { ImageColumn } from "./image-column";
import { MoneyCell } from "./money-cell";
import { NumberCell } from "./number-cell";
import { TextCell } from "./text-cell";
import { ToggleCell } from "./toggle-cell";

export type { CellContext } from "./cell-props";

const HIDE_BELOW = { md: "md", lg: "desk" } as const;

function cellOf(column: Column, row: Row, ctx: CellContext) {
  const value = cellValue(row, column.name);
  switch (column.type) {
    case "text":
      return <TextCell column={column} value={value} row={row} ctx={ctx} />;
    case "number":
      return <NumberCell column={column} value={value} row={row} ctx={ctx} />;
    case "money":
      return <MoneyCell column={column} value={value} row={row} ctx={ctx} />;
    case "badge":
      return <BadgeCell column={column} value={value} row={row} ctx={ctx} />;
    case "toggle":
      return <ToggleCell column={column} value={value} row={row} ctx={ctx} />;
    case "date":
      return <DateCell column={column} value={value} row={row} ctx={ctx} />;
    case "image":
      return <ImageColumn column={column} value={value} row={row} ctx={ctx} />;
  }
}

export function toTableColumn(column: Column, ctx: CellContext): TableColumn<Row> {
  const description = column.type === "text" ? column.description : undefined;
  return {
    key: column.name,
    header: column.label,
    cell: (row) => cellOf(column, row, ctx),
    sortable: column.sortable || undefined,
    hideBelow: column.hide_below ? HIDE_BELOW[column.hide_below] : undefined,
    numeric: column.type === "number" || column.type === "money" || undefined,
    mono: (column.type === "text" && column.mono) || undefined,
    align: column.type === "toggle" ? "center" : undefined,
    cardLabel: column.type === "badge" || column.type === "image" ? false : undefined,
    sub: description
      ? (row) => {
          const value = cellValue(row, description);
          return isEmpty(value) ? undefined : String(value);
        }
      : undefined,
  };
}

/** Known columns as DataTable columns, and the types this renderer does not know. */
export function tableColumns(
  columns: ReadonlyArray<Column | UnknownNode>,
  ctx: CellContext,
): { columns: TableColumn<Row>[]; unknown: string[] } {
  const known: TableColumn<Row>[] = [];
  const unknown: string[] = [];
  for (const column of columns) {
    if (isKnownColumn(column)) known.push(toTableColumn(column, ctx));
    else unknown.push(String(column.type));
  }
  return { columns: known, unknown };
}
