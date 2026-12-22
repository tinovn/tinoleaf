// `money` field: the amount is an integer in the smallest unit (http-contract.md §1), typed in the panel language.
// Non-negative whole VND uses tino-ui MoneyInput (IME-safe, formats with thousands separators and ₫, sends integer
// dong or null). Other currencies, decimals, or fields allowing negative values fall back to TextInput + money-input
// helpers until MoneyInput supports them.
import { useLayoutEffect, useRef, useState } from "react";
import { MoneyInput, TextInput } from "../../tino-ui";
import { currencyUnit } from "../../format";
import { formatMoneyWords } from "../../i18n/vi-money-words";
import {
  joinMoney,
  meaningfulBefore,
  moneyAmount,
  moneyText,
  positionAfter,
  splitMoney,
} from "../../form/money-input";
import type { MoneyField as MoneyFieldNode } from "../../schema";
import { controlProps, type FieldProps } from "./field-props";
import { FieldShell } from "./field-shell";

function CustomCurrencyMoneyInput({ field, value, onChange, onBlur, error, ids, ctx }: FieldProps<MoneyFieldNode>) {
  const { locale } = ctx;
  const decimals = field.decimals ?? 0;
  const negative = field.min === undefined || field.min < 0;
  const amount = typeof value === "number" ? value : null;
  const caret = useRef<number | null>(null);
  const [text, setText] = useState(() => moneyText(amount, locale, decimals));
  const [seen, setSeen] = useState(amount);
  const [seenLocale, setSeenLocale] = useState(locale);
  if (locale !== seenLocale) {
    // The marks changed meaning ("19,99" is 19.99 in vi, 1999 in en): write the amount in the new language.
    setSeenLocale(locale);
    setText(moneyText(amount, locale, decimals));
  }
  if (amount !== seen) {
    setSeen(amount);
    // A new outer amount the text does not stand for (form reset, saved record): show it.
    const parts = splitMoney(text, locale, decimals, negative);
    if (!parts || moneyAmount(parts, decimals) !== amount) setText(moneyText(amount, locale, decimals));
  }

  // tino-ui TextInput takes no ref: the input is found by its id.
  useLayoutEffect(() => {
    const el = document.getElementById(ids.control);
    if (caret.current === null || !(el instanceof HTMLInputElement)) return;
    if (el === document.activeElement) el.setSelectionRange(caret.current, caret.current);
    caret.current = null;
  }, [text, ids.control]);

  return (
    <TextInput
      {...controlProps(field, ids, error)}
      aria-label={ctx.text.moneyLabel(field.label, field.currency)}
      inputMode={decimals > 0 || negative ? "decimal" : "numeric"}
      unit={currencyUnit(field.currency, locale)}
      className="tabular-nums"
      invalid={Boolean(error)}
      placeholder={field.placeholder}
      autoComplete="off"
      value={text}
      onChange={(e) => {
        const raw = e.target.value;
        const parts = splitMoney(raw, locale, decimals, negative);
        if (!parts) return; // refused: the text stays as it was
        const next = joinMoney(parts, locale);
        const at = e.target.selectionStart ?? raw.length;
        caret.current = positionAfter(next, meaningfulBefore(raw, at, locale), locale);
        setText(next);
        onChange(moneyAmount(parts, decimals));
      }}
      onBlur={onBlur}
    />
  );
}

export function MoneyField(props: FieldProps<MoneyFieldNode>) {
  const { field, value, onChange, onBlur, error, ids, ctx } = props;
  const decimals = field.decimals ?? 0;
  const negative = field.min === undefined || field.min < 0;
  const useVndInput = field.currency === "VND" && decimals === 0 && !negative;
  const amount = typeof value === "number" ? value : null;
  const words = field.in_words && amount !== null ? formatMoneyWords(amount, field.currency, ctx.locale, decimals) : "";

  return (
    <FieldShell field={field} ids={ids} error={error}>
      {useVndInput ? (
        <MoneyInput
          {...controlProps(field, ids, error)}
          aria-label={ctx.text.moneyLabel(field.label, field.currency)}
          currency="VND"
          locale={ctx.locale === "en" ? "en-US" : "vi-VN"}
          invalid={Boolean(error)}
          placeholder={field.placeholder}
          value={amount}
          onChange={onChange}
          onBlur={onBlur}
        />
      ) : (
        <CustomCurrencyMoneyInput {...props} />
      )}
      {words && <p className="text-xs text-ink-3">{words}</p>}
    </FieldShell>
  );
}
