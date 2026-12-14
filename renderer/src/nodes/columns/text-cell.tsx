// `text` column: the value as text (server text is never HTML). `mono` for codes; `copyable` adds a copy button.
// `description` is drawn by DataTable as the second line (Column.sub, see index.tsx).
import { CopyButton } from "../../tino-ui";
import { lowerFirst } from "../../i18n";
import type { TextColumn } from "../../schema";
import { isEmpty, type CellProps } from "./cell-props";

export function TextCell({ column, value, ctx }: CellProps<TextColumn>) {
  if (isEmpty(value)) return null;
  const text = String(value);
  if (!column.copyable) return <>{text}</>;
  return (
    <span className="inline-flex max-w-full items-center gap-1.5">
      <span className="truncate">{text}</span>
      <CopyButton text={text} label={ctx.text.copyValue(lowerFirst(column.label, ctx.locale))} />
    </span>
  );
}
