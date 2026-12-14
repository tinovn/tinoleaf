// A field row of the design system (FieldRow: label and hint on the left, control on the right from 768 px) with
// the label tied to the control via htmlFor and hint/error ids wired for aria-describedby.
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
    <FieldRow
      label={field.label}
      hint={field.hint}
      error={error}
      htmlFor={ids.control}
      hintId={ids.hint}
      errorId={ids.error}
      block={block}
    >
      {children}
    </FieldRow>
  );
}
