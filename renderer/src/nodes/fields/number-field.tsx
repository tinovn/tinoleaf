// `number` field: TextInput (never type="number") that keeps the typed text, so "12," or "-" can be typed on the way
// to a number. Marks follow the panel language, as everywhere else in the panel: vi "1.500,5", en "1,500.5" (group
// marks before the one decimal mark), and a leading "-" only when `min` allows negatives. The value is a JS number
// ("1.500,5" → 1500.5 in vi), or null when empty or not a number yet. Leaving the field shows the number it stands
// for, grouped; a new outer value that the typed text does not stand for (form reset) replaces the text.
import { useState } from "react";
import { TextInput } from "../../tino-ui";
import type { Locale, NumberField as NumberFieldNode, Scalar } from "../../schema";
import { controlProps, type FieldProps } from "./field-props";
import { FieldShell } from "./field-shell";

const MARKS = { vi: { group: ".", decimal: "," }, en: { group: ",", decimal: "." } } as const;

const parse = (text: string, locale: Locale): number | null => {
  if (!/\d/.test(text)) return null;
  const { group, decimal } = MARKS[locale];
  const n = Number(text.split(group).join("").replace(decimal, "."));
  return Number.isFinite(n) ? n : null;
};

const shown = (value: Scalar, locale: Locale): string => {
  if (value === null) return "";
  if (typeof value !== "number") return String(value);
  return new Intl.NumberFormat(locale === "vi" ? "vi-VN" : "en-US", { maximumFractionDigits: 20 }).format(value);
};

export function NumberField({ field, value, onChange, onBlur, error, ids, ctx }: FieldProps<NumberFieldNode>) {
  const [text, setText] = useState(() => shown(value, ctx.locale));
  const [seen, setSeen] = useState(value);
  if (value !== seen) {
    setSeen(value);
    if (parse(text, ctx.locale) !== value) setText(shown(value, ctx.locale));
  }

  const negative = field.min === undefined || field.min < 0;
  const allowed = ctx.locale === "vi" ? /^-?[\d.]*,?\d*$/ : /^-?[\d,]*\.?\d*$/;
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
          if (!allowed.test(next) || (!negative && next.startsWith("-"))) return;
          setText(next);
          onChange(parse(next, ctx.locale));
        }}
        onBlur={() => {
          const n = parse(text, ctx.locale);
          if (n !== null) setText(shown(n, ctx.locale));
          onBlur();
        }}
      />
    </FieldShell>
  );
}
