// Shared props and empty-value presentation for read-only infolist entries.
import type { Text } from "../../i18n";
import type { Entry, ImageEntry, InfolistRecord, Locale, PageMeta, Scalar } from "../../schema";

export type EntryValue = Scalar | readonly string[];

export interface EntryContext {
  locale: Locale;
  timezone: string;
  text: Text;
  /** Boot.panel.path (e.g. "/admin"), used to build same-origin `_files` URLs for ImageEntry. */
  panelPath?: string;
  /** Current resource slug (e.g. "products"). */
  resource?: string;
  /** Current record key (e.g. "12"). */
  recordKey?: string;
  /** `InfolistRecord._urls`: safe relative URLs for `TextEntry` entries with `link`. */
  urls?: Readonly<Record<string, string>>;
  /** `InfolistRecord._props`: props of `app` entries, by entry name. */
  appProps?: InfolistRecord["_props"];
  /** The page the record is on, handed to `app` entries. */
  page?: PageMeta;
  /** Optional offline URL resolver used by static documentation showcases. */
  resolveFileUrl?: (field: string, index?: number) => string | undefined;
}

export interface EntryProps<E extends Entry> {
  entry: E;
  value: E extends ImageEntry ? EntryValue | undefined : Scalar | undefined;
  ctx: EntryContext;
}

export const isEmpty = (value: Scalar | undefined): value is null | undefined | "" =>
  value === null || value === undefined || value === "";

export function EmptyValue({ placeholder }: { placeholder?: string }) {
  return <span className="font-normal text-ink-3">{placeholder ?? "—"}</span>;
}
