// Schema column → tino-ui DataTable column. Columns of an unknown type are left out (http-contract.md §1); the
// list page reports them with UnsupportedNode.
import { IconTile, type Column as TableColumn } from "../../tino-ui";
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

const HIDE_BELOW = { md: "md", lg: "desk" } as const;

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
// text search meet the name twice. Phone cards have no columns to hold.
const NATURAL_WIDTH =
  "block md:before:invisible md:before:block md:before:h-0 md:before:w-max md:before:max-w-60 md:before:overflow-hidden md:before:content-[attr(data-natural)]";

/** `cell` of the first text column, at least as wide as its text up to 240 px. */
function withNaturalWidth(column: TextColumn, cell: TableColumn<Row>["cell"]): TableColumn<Row>["cell"] {
  const naturalWidthCell = (row: Row) => {
    const value = cellValue(row, column.name);
    if (isEmpty(value)) return cell(row);
    const { display, truncated } = truncateGraphemes(String(value), column.limit);
    return (
      <span className={NATURAL_WIDTH} data-natural={display} title={truncated ? undefined : String(value)}>
        <span className="md:line-clamp-1 md:break-all">{cell(row)}</span>
      </span>
    );
  };
  return naturalWidthCell;
}

/** Marks a cell with nothing to show or edit: on a phone's cards it goes together with its label (styles.css). */
function withEmptyMark(column: Column, { cell, sub }: TableColumn<Row>, ctx: CellContext): TableColumn<Row>["cell"] {
  const markedCell = (row: Row) => {
    const empty = column.type !== "image" && isEmpty(cellValue(row, column.name)) && !sub?.(row);
    return empty && !asInlineEditableColumn(column, row, ctx) ? <span data-empty-cell="" /> : cell(row);
  };
  return markedCell;
}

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
    // With a `description` the name already keeps to one line (Column.sub).
    if (known.length === 0 && column.type === "text" && !column.description && !column.note && !column.month) {
      tableColumn.cell = withNaturalWidth(column, tableColumn.cell);
    }
    if (known.length > 0) tableColumn.cell = withEmptyMark(column, tableColumn, ctx);
    known.push(tableColumn);
  }
  return { columns: known, unknown };
}
