// 422 `errors` → the field (and exact dotted path) each message belongs to. Keys are field names or dotted paths
// (`items.2.title`, `items.2.options.0.label`); each belongs to the longest field name it equals or starts with.
// `byField` keeps the first message per top-level field (used by non-repeater fields and tab error counts);
// `byPath` preserves exact dotted keys so Repeater places errors under the exact sub-field or Repeater header.
// Messages that match no field of the form are returned apart in `other`, so the form can show them at the top.
export interface MappedErrors {
  /** First message of each top-level field, by field name. */
  byField: Record<string, string>;
  /** Exact key (including dotted repeater paths) → first message, for every key belonging to a declared field. */
  byPath: Record<string, string>;
  /** Messages for keys that are not fields of this form. */
  other: string[];
}

export function mapErrors(errors: Record<string, readonly string[]>, fieldNames: readonly string[]): MappedErrors {
  const names = new Set(fieldNames);
  const longestFirst = [...fieldNames].sort((a, b) => b.length - a.length);
  const byField: Record<string, string> = {};
  const byPath: Record<string, string> = {};
  const other: string[] = [];
  for (const [key, messages] of Object.entries(errors)) {
    const message = messages[0];
    if (!message) continue;
    const name = names.has(key) ? key : longestFirst.find((n) => key.startsWith(`${n}.`));
    if (name === undefined) {
      other.push(message);
    } else {
      byField[name] ??= message;
      byPath[key] ??= message;
    }
  }
  return { byField, byPath, other };
}
