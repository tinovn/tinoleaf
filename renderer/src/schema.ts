// Types of the schema v1 contract (schema/types.gen.ts, generated from schema/v1/tinoleaf.schema.json by
// `pnpm schema:types`, never edited; schema/v1/types.gen.ts is a copy of it) and the
// narrowing helpers the renderer needs. `Error` and `Record` of the contract are renamed so they do not shadow
// the globals.
import type {
  Boot,
  Column,
  CustomPageBlock,
  Entry,
  Error as ErrorBody,
  Field,
  Record as RecordData,
  Widget,
} from "./schema/types.gen";

export type * from "./schema/types.gen";
export type { ErrorBody, RecordData };

/** The schema version this renderer is built for. */
export const SCHEMA_VERSION = 1;

const COLUMN_TYPES = new Set<string>(["text", "number", "money", "badge", "toggle", "date", "image"]);
const FIELD_TYPES = new Set<string>([
  "text",
  "textarea",
  "select",
  "toggle",
  "number",
  "money",
  "date",
  "datetime",
  "multi_select",
  "checkbox_list",
  "radio",
  "tags",
  "file_upload",
  "json",
  "repeater",
]);
const ENTRY_TYPES = new Set<string>(["text", "number", "money", "badge", "boolean", "date", "image", "json", "app"]);
const WIDGET_TYPES = new Set<string>(["stats", "table", "chart"]);
const CUSTOM_PAGE_BLOCK_TYPES = new Set<string>(["widgets", "table", "form", "app"]);

/** A node whose `type` this renderer does not know (a newer server): drawn as UnsupportedNode. */
export interface UnknownNode {
  type: string;
  [key: string]: unknown;
}

const typeOf = (node: unknown): string =>
  typeof node === "object" && node !== null && typeof (node as { type?: unknown }).type === "string"
    ? (node as { type: string }).type
    : "";

export const isKnownColumn = (node: Column | UnknownNode): node is Column => COLUMN_TYPES.has(typeOf(node));
export const isKnownField = (node: Field | UnknownNode): node is Field => FIELD_TYPES.has(typeOf(node));
export const isKnownEntry = (node: Entry | UnknownNode): node is Entry => ENTRY_TYPES.has(typeOf(node));
export const isKnownWidget = (node: Widget | UnknownNode): node is Widget => WIDGET_TYPES.has(typeOf(node));
export const isKnownCustomPageBlock = (node: CustomPageBlock | UnknownNode): node is CustomPageBlock =>
  CUSTOM_PAGE_BLOCK_TYPES.has(typeOf(node));

/** Reads the Boot JSON of `data-boot`. Throws with a plain message when it is missing or not schema 1. */
export function parseBoot(raw: string | undefined): Boot {
  if (!raw) throw new Error("Tinoleaf: #tinoleaf has no data-boot attribute");
  const value: unknown = JSON.parse(raw);
  const boot = value as Partial<Boot> | null;
  if (!boot || typeof boot !== "object" || !boot.panel || typeof boot.panel.path !== "string") {
    throw new Error("Tinoleaf: data-boot is not a Boot document");
  }
  if (boot.schema !== SCHEMA_VERSION) {
    throw new Error(`Tinoleaf: renderer is built for schema ${SCHEMA_VERSION}, panel sent schema ${String(boot.schema)}`);
  }
  return boot as Boot;
}
