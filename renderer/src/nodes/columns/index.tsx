// Schema column → tino-ui DataTable column. Columns of an unknown type are left out (http-contract.md §1); the
// list page reports them with UnsupportedNode.
import type { CSSProperties } from "react";
import { cx, IconTile, type Column as TableColumn } from "../../tino-ui";
import { isDuoIconName } from "../../actions/run-custom-action";
import { isKnownColumn, type Color, type Column, type Row, type TextColumn, type UnknownNode } from "../../schema";
import { BadgeCell } from "./badge-cell";
import { cellValue, isEmpty, type CellContext } from "./cell-props";
import { DateCell } from "./date-cell";
import { ImageColumn } from "./image-column";
import { InlineEditPopover, asInlineEditableColumn } from "./inline-edit-popover";
import { InlineToggle, asInlineToggle } from "./inline-toggle";
import { MoneyCell } from "./money-cell";
import { NumberCell } from "./number-cell";
import { TextCell, truncateGraphemes } from "./text-cell";
import { ToggleCell } from "./toggle-cell";

export type { CellContext } from "./cell-props";

/** The row's icon tile; an icon this bundle does not know leaves the place empty. */
function tileOf(row: Row) {
  const tile = row._tile;
  return tile && isDuoIconName(tile.icon) ? <IconTile icon={tile.icon} hue={tile.hue} size={36} /> : null;
}

// `xl` is left to `useColumnsForWidth`: the design system has no such width, and would hide the column on cards too.
const HIDE_BELOW = { md: "md", lg: "desk", xl: undefined } as const;

function cellOf(column: Column, row: Row, ctx: CellContext) {
  const value = cellValue(row, column.name);
  const editableColumn = asInlineEditableColumn(column, row, ctx);
  if (editableColumn) {
    return <InlineEditPopover column={editableColumn} value={value} row={row} ctx={ctx} />;
  }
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
      if (asInlineToggle(column, row, ctx)) return <InlineToggle column={column} value={value} row={row} ctx={ctx} />;
      return <ToggleCell column={column} value={value} row={row} ctx={ctx} />;
    case "date":
      return <DateCell column={column} value={value} row={row} ctx={ctx} />;
    case "image":
      return <ImageColumn column={column} value={value} row={row} ctx={ctx} />;
  }
}

const NOTE_COLOR: Record<Color, string> = {
  success: "text-ok",
  warning: "text-warn",
  danger: "text-bad",
  info: "text-info",
  neutral: "",
};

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
    cardLabel: (column.type === "badge" && !column.plain) || column.type === "image" ? false : undefined,
    lead: column.type === "text" && column.tile ? tileOf : undefined,
    sub: description || column.note
      ? (row) => {
          const value = description ? cellValue(row, description) : undefined;
          const note = column.note ? row._notes?.[column.name] : undefined;
          if (isEmpty(value) && !note) return undefined;
          const colored = note && <span className={NOTE_COLOR[note.color ?? "neutral"]}>{note.text}</span>;
          // A note alone is short and never cut: "3 days left" must stay readable in a narrow date column.
          if (isEmpty(value)) return colored;
          const full = String(value);
          // Zero intrinsic width keeps auto-layout tables from widening the column for long descriptions;
          // min-w-full fills the column width set by the main text so truncate clips with an ellipsis.
          return (
            <span className="block w-0 min-w-full truncate" title={full}>
              {full}
              {colored && <> · {colored}</>}
            </span>
          );
        }
      : undefined,
  };
}

// A name keeps to one line and ends in an ellipsis when its column is narrower. Breaking anywhere, clamped to one line,
// does that without `nowrap`, whose minimum width is the whole name. A hidden line of
// the same text, no higher than 0 and no wider than 240 px, holds the column open: short codes stay narrow and long
// names get 240 px, more when the table has room. It is CSS content of a hidden box, so neither screen readers nor
// text search meet the name twice. Phone cards have no columns to hold. Other text columns give way sooner, at 112 px,
// so that seven columns fit a laptop without a scroll bar. A column of several lines (`lines`) is there to be read, and is
// held open at 240 px too.
const NATURAL_WIDTH =
  "block whitespace-normal md:before:invisible md:before:block md:before:h-0 md:before:w-max md:before:overflow-hidden md:before:content-[attr(data-natural)]";
const CLAMP = "md:line-clamp-1 md:break-all";
// Inside a link or the button of a cut text: its focus ring is not cut off, and a button breaks only from within.
const CLAMP_INSIDE =
  "md:[&_[data-cell-text]]:line-clamp-1 md:[&_[data-cell-text]]:break-all md:[&_[data-cell-text]]:whitespace-normal";

/** Text that may be cut in a tight table: not codes, months, or text with a button or an icon beside it. */
const mayGiveWay = (column: TextColumn): boolean =>
  !column.mono &&
  !column.month &&
  !column.copyable &&
  !column.editable &&
  (!column.link || column.link === "page");

/** `cell` of a text column, at least as wide as its text up to `width`: 240 px with its tile in the first column or one of several lines, 112 px in others. */
function withNaturalWidth(
  column: TextColumn,
  cell: TableColumn<Row>["cell"],
  width: string,
): TableColumn<Row>["cell"] {
  const naturalWidthCell = (row: Row) => {
    const value = cellValue(row, column.name);
    if (isEmpty(value)) return cell(row);
    const { display, truncated } = truncateGraphemes(String(value), column.limit);
    const inside = (truncated && !column.masked) || (mayGiveWay(column) && row._urls?.[column.name]);
    const clamp = inside ? CLAMP_INSIDE : CLAMP;
    return (
      <span
        className={cx(NATURAL_WIDTH, width)}
        data-natural={display}
        title={truncated || column.lines ? undefined : String(value)}
      >
        <span className={column.lines ? undefined : clamp}>{cell(row)}</span>
      </span>
    );
  };
  return naturalWidthCell;
}

/** `cell` with its text at least `pixels` wide in a table; the second line below fills the same width. */
function withMinWidth(cell: TableColumn<Row>["cell"], pixels: number): TableColumn<Row>["cell"] {
  const minWidthCell = (row: Row) => (
    <span className="block md:min-w-(--column-min-width)" style={{ "--column-min-width": `${pixels}px` } as CSSProperties}>
      {cell(row)}
    </span>
  );
  return minWidthCell;
}

// The first column names the row: one style whether or not it has a second line, a link, digits, or a month. The design
// system does this only for plain text and cells with a second line. A choice shown as plain words counts as text; colored
// labels and switches keep their own look.
const namesTheRow = (column: Column): boolean =>
  ["text", "number", "money", "date"].includes(column.type) || (column.type === "badge" && Boolean(column.plain));

function asRowName(cell: TableColumn<Row>["cell"]): TableColumn<Row>["cell"] {
  const rowNameCell = (row: Row) => (
    <span className="text-[15px] font-semibold text-ink [&_a]:font-semibold">{cell(row)}</span>
  );
  return rowNameCell;
}

/** Marks a cell with nothing to show or edit: on a phone's cards it goes together with its label (styles.css). */
function withEmptyMark(column: Column, { cell, sub }: TableColumn<Row>, ctx: CellContext): TableColumn<Row>["cell"] {
  const markedCell = (row: Row) => {
    const empty = column.type !== "image" && isEmpty(cellValue(row, column.name)) && !sub?.(row);
    return empty && !asInlineEditableColumn(column, row, ctx) ? <span data-empty-cell="" /> : cell(row);
  };
  return markedCell;
}

/** Rows with a second line are about 60 px high: the padding of one-line rows would make them 72. */
export const tableRowClassName = (columns: ReadonlyArray<TableColumn<Row>>): string | undefined =>
  columns.some((column) => column.sub) ? "md:[&_tbody_td]:py-2" : undefined;

/** Known columns as DataTable columns, and the types this renderer does not know. An image column placed
 * first, before a text column, becomes that column's thumbnail (`lead`), as the design system's list puts the
 * tile beside the name: the name stays the first cell, also on a phone's cards. */
export function tableColumns(
  columns: ReadonlyArray<Column | UnknownNode>,
  ctx: CellContext,
): { columns: TableColumn<Row>[]; unknown: string[] } {
  const known: TableColumn<Row>[] = [];
  const unknown: string[] = [];
  const nodes = columns.filter((column): column is Column => {
    if (isKnownColumn(column)) return true;
    unknown.push(String(column.type));
    return false;
  });
  const [first, second] = nodes;
  const thumbnail = first?.type === "image" && second?.type === "text" ? first : undefined;
  for (const column of thumbnail ? nodes.slice(1) : nodes) {
    const tableColumn = toTableColumn(column, ctx);
    if (thumbnail && column === second) tableColumn.lead = (row) => cellOf(thumbnail, row, ctx);
    const isFirst = known.length === 0;
    if (column.type === "text" && (mayGiveWay(column) || column.lines || (isFirst && !column.month))) {
      tableColumn.cell = withNaturalWidth(
        column,
        tableColumn.cell,
        // The tile of the first column takes 48 px of its room.
        !isFirst && !column.lines ? "md:before:max-w-28" : tableColumn.lead ? "md:before:max-w-48" : "md:before:max-w-60",
      );
    }
    if (column.type === "text" && column.min_width) tableColumn.cell = withMinWidth(tableColumn.cell, column.min_width);
    if (!isFirst) tableColumn.cell = withEmptyMark(column, tableColumn, ctx);
    else if (namesTheRow(column)) tableColumn.cell = asRowName(tableColumn.cell);
    known.push(tableColumn);
  }
  return { columns: known, unknown };
}
