// A field row of the design system (FieldRow: label and hint on the left, control on the right from 768 px) with
// the error under the control. FieldRow draws its texts without ids, so the shell adds the ids the control's
// aria-describedby points to: a hidden copy of the hint and the visible error.
import type { ReactNode } from "react";
import { FieldRow } from "../../tino-ui";
import type { Field } from "../../schema";
import type { FieldIds } from "./field-props";

export interface FieldShellProps {
  field: Field;
  ids: FieldIds;
  error?: string;
  /** Control under the label across the whole row (textarea). */
  block?: boolean;
  children: ReactNode;
}

export function FieldShell({ field, ids, error, block, children }: FieldShellProps) {
  return (
    <FieldRow label={field.label} hint={field.hint} block={block}>
      {children}
      {field.hint && (
        <span id={ids.hint} className="sr-only">
          {field.hint}
        </span>
      )}
      {error && (
        <p id={ids.error} className="mt-1.5 text-[13px] leading-normal text-bad">
          {error}
        </p>
      )}
    </FieldRow>
  );
}
