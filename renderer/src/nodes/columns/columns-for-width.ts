// `hide_below: "xl"` (schema/v1 1.25): such a column is left out of tables in a window of 768 to 1279 px. Phones show
// cards, which have room for it. The design system hides `md` and `lg` columns by itself, on cards too.
import { useMemo } from "react";
import type { Column, UnknownNode } from "../../schema";
import { useNarrowTables } from "../../use-wide-screen";

type AnyColumn = Column | UnknownNode;

export const isWideOnly = (column: AnyColumn): boolean => "hide_below" in column && column.hide_below === "xl";

/** The columns to draw at this width, for a table without a column menu. */
export function useColumnsForWidth(columns: ReadonlyArray<AnyColumn>): ReadonlyArray<AnyColumn> {
  const narrow = useNarrowTables();
  return useMemo(() => (narrow ? columns.filter((column) => !isWideOnly(column)) : columns), [columns, narrow]);
}
