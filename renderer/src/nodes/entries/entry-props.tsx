// Shared props and empty-value presentation for read-only infolist entries.
import { useContext } from "react";
import type { Text } from "../../i18n";
import type { Entry, ImageEntry, InfolistRecord, Locale, PageMeta, Scalar } from "../../schema";
import { PanelContext } from "../../shell/panel-context";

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
  /** `InfolistRecord._urls`: addresses for `TextEntry` entries with `link`. */
  urls?: Readonly<Record<string, string>>;
  /** `InfolistRecord._props`: props of `app` entries, by entry name. */
  appProps?: InfolistRecord["_props"];
  /** `InfolistRecord._colors`: colors of the values, by entry name. */
  colors?: InfolistRecord["_colors"];
  /** `InfolistRecord._sections`: what named sections show besides their entries. */
  sections?: InfolistRecord["_sections"];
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

/** Text shown where there is no value: `Panel::empty_entry_text`, or a dash. */
export const useEmptyText = (): string => useContext(PanelContext)?.empty_entry_text ?? "—";

export function EmptyValue({ placeholder }: { placeholder?: string }) {
  const empty = useEmptyText();
  return <span className="font-normal text-ink-3">{placeholder ?? empty}</span>;
}
