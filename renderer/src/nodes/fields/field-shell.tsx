// Field wrapper inside form cards: stacked label-over-control for FormGrid (full cell width, 72ch hint measure),
// and horizontal FieldRow for toggle switches (label left, switch right), with htmlFor and hint/error ids wired.
import type { ReactNode } from "react";
import { FieldRow } from "../../tino-ui";
import type { Field } from "../../schema";
import type { FieldIds } from "./field-props";

export interface FieldShellProps {
  field: Field;
  ids: FieldIds;
  error?: string;
  action?: ReactNode;
  children: ReactNode;
}

export function FieldShell({ field, ids, error, action, children }: FieldShellProps) {
  if (field.type === "toggle") {
    return (
      <FieldRow
        label={field.label}
        hint={field.hint}
        error={error}
        htmlFor={ids.control}
        hintId={ids.hint}
        errorId={ids.error}
        className="border-t-0! py-1!"
      >
        {children}
      </FieldRow>
    );
  }
  if (field.type === "checkbox_list" || field.type === "radio") {
    const describedBy = [field.hint ? ids.hint : null, error ? ids.error : null].filter(Boolean).join(" ") || undefined;
    return (
      <fieldset aria-describedby={describedBy} className="m-0 min-w-0 border-0 p-0">
        <legend className="mb-1.5 block text-sm font-semibold text-ink">{field.label}</legend>
        <div className="flex min-w-0 flex-col gap-1.5">
          {children}
          {field.hint && (
            <p id={ids.hint} className="max-w-[72ch] text-[12.5px] leading-normal text-ink-3">
              {field.hint}
            </p>
          )}
          {error && (
            <p id={ids.error} className="text-[13px] leading-normal text-bad">
              {error}
            </p>
          )}
        </div>
      </fieldset>
    );
  }
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      {action ? (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <label htmlFor={ids.control} className="block text-sm font-semibold text-ink">
            {field.label}
          </label>
          {action}
        </div>
      ) : (
        <label htmlFor={ids.control} className="block text-sm font-semibold text-ink">
          {field.label}
        </label>
      )}
      {children}
      {field.hint && (
        <p id={ids.hint} className="max-w-[72ch] text-[12.5px] leading-normal text-ink-3">
          {field.hint}
        </p>
      )}
      {error && (
        <p id={ids.error} className="text-[13px] leading-normal text-bad">
          {error}
        </p>
      )}
    </div>
  );
}
