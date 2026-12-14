// 422 `errors` → the field each message belongs to. Keys are field names; a dotted key (`items.0.name`) belongs to
// the longest field name it starts with (`items`). Messages that match no field of the form are returned apart,
// so the form can still show them at the top.
export interface MappedErrors {
  /** First message of each field, by field name. */
  byField: Record<string, string>;
  /** Messages for keys that are not fields of this form. */
  other: string[];
}

export function mapErrors(errors: Record<string, readonly string[]>, fieldNames: readonly string[]): MappedErrors {
  const names = new Set(fieldNames);
  const longestFirst = [...fieldNames].sort((a, b) => b.length - a.length);
  const byField: Record<string, string> = {};
  const other: string[] = [];
  for (const [key, messages] of Object.entries(errors)) {
    const message = messages[0];
    if (!message) continue;
    const name = names.has(key) ? key : longestFirst.find((n) => key.startsWith(`${n}.`));
    if (name === undefined) other.push(message);
    else byField[name] ??= message;
  }
  return { byField, other };
}
