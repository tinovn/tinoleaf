// `money` field, temporary (P5 brings the real one with typing in the panel language): digits only, the value is an
// integer in the smallest unit (http-contract.md §1) shown grouped, e.g. 390000 → "390.000" with unit "đ".
import { TextInput } from "../../tino-ui";
import { formatNumber } from "../../format";
import type { MoneyField as MoneyFieldNode } from "../../schema";
import { controlProps, type FieldProps } from "./field-props";
import { FieldShell } from "./field-shell";

export function MoneyField({ field, value, onChange, onBlur, error, ids, ctx }: FieldProps<MoneyFieldNode>) {
  const decimals = field.decimals ?? 0;
  const shown = typeof value === "number" ? formatNumber(value / 10 ** decimals, ctx.locale, decimals) : "";
  return (
    <FieldShell field={field} ids={ids} error={error}>
      <TextInput
        {...controlProps(field, ids, error)}
        inputMode="numeric"
        unit={field.currency === "VND" ? "đ" : field.currency}
        className="tabular-nums"
        invalid={Boolean(error)}
        placeholder={field.placeholder}
        autoComplete="off"
        value={shown}
        onChange={(e) => {
          const digits = e.target.value.replace(/\D/g, "").replace(/^0+(?=\d)/, "");
          onChange(digits === "" ? null : Number(digits));
        }}
        onBlur={onBlur}
      />
    </FieldShell>
  );
}
