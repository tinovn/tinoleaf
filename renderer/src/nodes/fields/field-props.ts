// What every form field receives. One component per field type; `index.tsx` picks it. The form engine
// (src/form) owns the values, errors and ids; a field only draws its control inside FieldShell.
import type { Text } from "../../i18n";
import type {
  CheckboxListField,
  Choice,
  Field,
  FieldValue,
  FileItem,
  FileUploadField,
  Locale,
  MultiSelectField,
  OptionsRequest,
  RepeaterField,
  RepeaterItem,
  Scalar,
  TagsField,
} from "../../schema";

export interface RepeaterFormHelpers {
  /** Exact dotted path error lookup (server 422 or shown client validation error). */
  errorOf: (path: string) => string | undefined;
  /** True when any active error equals `prefix` or starts with `${prefix}.`. */
  hasErrorUnder: (prefix: string) => boolean;
  /** Marks a dotted sub-field path as touched/blurred. */
  onBlurPath: (path: string) => void;
  /** Deterministic DOM ids for any dotted path so focus lands on the first error. */
  idsOfPath: (path: string) => FieldIds;
  /** Incremented on each failed submit so collapsed cards containing an error auto-expand. */
  errorRevision: number;
}

export interface FieldContext {
  locale: Locale;
  /** Boot.panel.timezone, for date-time fields. */
  timezone: string;
  text: Text;
  /** Resource slug of the form, for `_options/{resource}/{field}` and `_uploads/{resource}/{field}`. */
  resource: string;
  /** Key of the record being edited (sent as `record=` to `_options`); absent on create. */
  recordKey?: string;
  /** Custom action name when rendered inside an ActionDialog (sent as `action=` to `_options`). */
  actionName?: string;
  /** Custom page + form block scope when rendered inside a `kind = "custom"` page form or header action dialog. */
  customPage?: { page: string; block: string };
  /** `Record.labels`: label of the current value of select fields without static options. */
  labels: Readonly<Record<string, string>>;
  /** `Record.multi_labels`: value → label maps of current multi_select relationship fields. */
  multiLabels?: Readonly<Record<string, Readonly<Record<string, string>>>>;
  /** `Record.files`: same-origin preview metadata for `file_upload` fields (field → FileItem[]). */
  files?: Readonly<Record<string, readonly FileItem[]>>;
  /** Visible snapshot of the enclosing form or action dialog, sent as `OptionsRequest.form`. */
  formValues?: Readonly<Record<string, unknown>>;
  /** Effective values of sibling fields in the current scope (for tracking `depends_on` changes). */
  scopeValues?: Readonly<Record<string, FieldValue | undefined>>;
  /** Dotted Repeater-only path prefix (without indices) when inside a Repeater (e.g. `option_groups`). */
  optionsPathPrefix?: string;
  /** Visible snapshot of the enclosing Repeater item, sent as `OptionsRequest.item`. */
  repeaterItem?: Readonly<Record<string, unknown>>;
  /** Current 0-based Repeater index path (1 or 2 levels), sent as `OptionsRequest.item_index`. */
  repeaterItemIndex?: readonly [number] | readonly [number, number];
  /** Optional offline resolver for `options_from_server` (used by static docs showcases without a server). */
  resolveServerOptions?: (fieldPath: string, request: OptionsRequest) => readonly Choice[];
  /** Called by async fields (such as `file_upload`) while uploads are in flight so the form can hold Save. */
  onPendingChange?: (fieldName: string, pending: boolean) => void;
  /** Dotted-path helpers supplied by FormPage / RelationFormDialog for Repeater fields. */
  repeater?: RepeaterFormHelpers;
}

export interface FieldIds {
  /** The control itself (input, textarea, select, combobox input, or group container). */
  control: string;
  hint: string;
  error: string;
}

export type ValueOfField<F extends Field> = F extends RepeaterField
  ? RepeaterItem[]
  : F extends MultiSelectField | CheckboxListField | TagsField
    ? string[]
    : F extends FileUploadField
      ? FieldValue
      : Scalar;

export interface FieldProps<F extends Field> {
  field: F;
  value: ValueOfField<F>;
  onChange: (value: ValueOfField<F>) => void;
  /** Leaving the field shows its browser-side rule errors. */
  onBlur: () => void;
  error?: string;
  ids: FieldIds;
  ctx: FieldContext;
}

/** Accessible name, error state and description of a field's control. */
export function controlProps(field: Field, ids: FieldIds, error: string | undefined) {
  const describedBy = [field.hint ? ids.hint : null, error ? ids.error : null].filter(Boolean).join(" ");
  return {
    id: ids.control,
    "aria-label": field.label,
    "aria-required": field.required || undefined,
    "aria-describedby": describedBy || undefined,
    disabled: field.disabled,
  };
}
