// Shared props and empty-value presentation for read-only infolist entries.
import type { Text } from "../../i18n";
import type { Entry, Locale, Scalar } from "../../schema";

export interface EntryContext {
  locale: Locale;
  timezone: string;
  text: Text;
}

export interface EntryProps<E extends Entry> {
  entry: E;
  value: Scalar | undefined;
  ctx: EntryContext;
}

export const isEmpty = (value: Scalar | undefined): value is null | undefined | "" =>
  value === null || value === undefined || value === "";

export function EmptyValue({ placeholder }: { placeholder?: string }) {
  return <span className="font-normal text-ink-3">{placeholder ?? "—"}</span>;
}
