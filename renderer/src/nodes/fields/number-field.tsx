// `number` field: TextInput (never type="number") that keeps the typed text, so "12," or "-" can be typed on the way
// to a number. Digits, one decimal separator ("," or "."), and a leading "-" only when `min` allows negatives. The
// value is a JS number ("12,5" → 12.5), or null when empty or not a number yet. A new outer value that the typed text
// does not stand for (form reset) replaces the text.
import { useState } from "react";
import { TextInput } from "../../tino-ui";
import type { Locale, NumberField as NumberFieldNode, Scalar } from "../../schema";
import { controlProps, type FieldProps } from "./field-props";
import { FieldShell } from "./field-shell";

const parse = (text: string): number | null => (/\d/.test(text) ? Number(text.replace(",", ".")) : null);

const shown = (value: Scalar, locale: Locale): string => {
  if (value === null) return "";
  const text = String(value);
  return typeof value === "number" && locale === "vi" ? text.replace(".", ",") : text;
};

export function NumberField({ field, value, onChange, onBlur, error, ids, ctx }: FieldProps<NumberFieldNode>) {
  const [text, setText] = useState(() => shown(value, ctx.locale));
  const [seen, setSeen] = useState(value);
  if (value !== seen) {
    setSeen(value);
    if (parse(text) !== value) setText(shown(value, ctx.locale));
  }

  const negative = field.min === undefined || field.min < 0;
  const allowed = negative ? /^-?\d*[.,]?\d*$/ : /^\d*[.,]?\d*$/;
  const wholeSteps = field.step === undefined || (Number.isInteger(field.step) && field.step >= 1);

  return (
    <FieldShell field={field} ids={ids} error={error}>
      <TextInput
        {...controlProps(field, ids, error)}
        inputMode={wholeSteps && !negative ? "numeric" : "decimal"}
        unit={field.suffix}
        className="tabular-nums"
        invalid={Boolean(error)}
        placeholder={field.placeholder}
        autoComplete="off"
        value={text}
        onChange={(e) => {
          const next = e.target.value;
          if (!allowed.test(next)) return;
          setText(next);
          onChange(parse(next));
        }}
        onBlur={onBlur}
      />
    </FieldShell>
  );
}
