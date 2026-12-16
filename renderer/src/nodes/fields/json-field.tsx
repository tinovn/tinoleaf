// `json` field: monospace Textarea (default 8 rows) with live JSON.parse syntax validation reporting 1-based line
// and column without blocking form submission (the server decides), plus a secondary format button that indents
// valid JSON with 2 spaces.
import { useMemo } from "react";
import { Button, Textarea } from "../../tino-ui";
import type { JsonField as JsonFieldNode } from "../../schema";
import { controlProps, type FieldProps } from "./field-props";
import { FieldShell } from "./field-shell";
import { checkJsonText } from "./json-syntax";

export function JsonField({ field, value, onChange, onBlur, error, ids, ctx }: FieldProps<JsonFieldNode>) {
  const text = value === null ? "" : String(value);
  const checked = useMemo(() => checkJsonText(text), [text]);
  const syntaxError =
    !field.disabled && checked.kind === "invalid"
      ? ctx.text.jsonInvalid(checked.position.line, checked.position.column)
      : undefined;
  const displayedError = error ?? syntaxError;
  const canFormat = !field.disabled && checked.kind === "valid";

  const handleFormat = () => {
    if (!canFormat) return;
    onChange(JSON.stringify(checked.value, null, 2));
  };

  return (
    <FieldShell
      field={field}
      ids={ids}
      error={displayedError}
      action={
        <Button kind="secondary" size="sm" disabled={!canFormat} onClick={handleFormat}>
          {ctx.text.jsonFormat}
        </Button>
      }
    >
      <Textarea
        {...controlProps(field, ids, displayedError)}
        mono
        rows={field.rows ?? 8}
        spellCheck={false}
        placeholder={field.placeholder}
        invalid={Boolean(displayedError)}
        value={text}
        onChange={(e) => onChange(e.target.value === "" ? null : e.target.value)}
        onBlur={onBlur}
      />
    </FieldShell>
  );
}
