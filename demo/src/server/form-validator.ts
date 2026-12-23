// Server-side form, repeater, dependent-options, and inline-cell validation matching `http-contract.md` §4.
import type {
  Choice,
  EditableCellSpec,
  Field,
  FieldCondition,
  FieldValue,
  Form,
  RepeaterField,
  RepeaterItem,
  Scalar,
  Section,
} from "@renderer/schema";
import { parseDateOnlyMs } from "../data/dates";
import type {
  DemoDatabaseView,
  DemoResourceSpec,
  DemoStoredRecord,
  DemoValidationErrors,
} from "../industries/types";

export function collectSectionFields(section: Section): Field[] {
  if (section.items && section.items.length > 0) {
    const out: Field[] = [];
    for (const item of section.items) {
      if (item.type === "fieldset") out.push(...item.fields);
      else out.push(item);
    }
    return out;
  }
  return [...section.fields];
}

export function collectFormFields(form: Form | undefined): Field[] {
  if (!form) return [];
  if (form.tabs && form.tabs.length > 0) {
    return form.tabs.flatMap((tab) => tab.sections.flatMap(collectSectionFields));
  }
  return form.sections.flatMap(collectSectionFields);
}

export function evaluateFieldCondition(cond: FieldCondition | undefined, state: Record<string, unknown>): boolean {
  if (!cond) return false;
  const val = state[cond.field];
  const isFilled =
    val !== null &&
    val !== undefined &&
    val !== "" &&
    !(Array.isArray(val) && val.length === 0);

  switch (cond.op) {
    case "filled":
      return isFilled;
    case "blank":
      return !isFilled;
    case "eq":
      return val === cond.value;
    case "neq":
      return val !== cond.value;
    case "in":
      return Array.isArray(cond.values) && cond.values.some((item) => item === val);
    case "not_in":
      return !Array.isArray(cond.values) || !cond.values.some((item) => item === val);
  }
}

export function computeFieldVisibilityAndLock(
  fields: readonly Field[],
  mergedState: Record<string, unknown>,
): { visible: Set<string>; disabled: Set<string>; effectiveState: Record<string, unknown> } {
  const effectiveState: Record<string, unknown> = { ...mergedState };
  const visible = new Set<string>(fields.map((f) => f.name));

  // Pass 1..N to settle visibility chains without cycles; hidden field values count as null.
  for (let pass = 0; pass < Math.min(fields.length, 6); pass++) {
    let changed = false;
    for (const field of fields) {
      const isVis = field.visible_when ? evaluateFieldCondition(field.visible_when, effectiveState) : true;
      if (!isVis && visible.has(field.name)) {
        visible.delete(field.name);
        effectiveState[field.name] = null;
        changed = true;
      } else if (isVis && !visible.has(field.name)) {
        visible.add(field.name);
        effectiveState[field.name] = mergedState[field.name] ?? null;
        changed = true;
      }
    }
    if (!changed) break;
  }

  const disabled = new Set<string>();
  for (const field of fields) {
    if (field.disabled || (field.disabled_when && evaluateFieldCondition(field.disabled_when, effectiveState))) {
      disabled.add(field.name);
    }
  }

  return { visible, disabled, effectiveState };
}

function defaultValueForField(field: Field): FieldValue {
  if (field.type === "repeater") return field.default ? structuredClone(field.default) : [];
  if (field.default !== undefined) {
    return Array.isArray(field.default) ? [...field.default] : field.default;
  }
  if (field.type === "toggle") return false;
  if (field.type === "multi_select" || field.type === "checkbox_list" || field.type === "tags") return [];
  return null;
}

function addError(errors: DemoValidationErrors, key: string, msg: string): void {
  const existing = errors[key];
  if (existing) existing.push(msg);
  else errors[key] = [msg];
}

function isEmptyFieldValue(value: FieldValue | undefined): boolean {
  if (value === null || value === undefined || value === "") return true;
  if (Array.isArray(value)) return value.length === 0;
  return false;
}

function validateScalarFieldRules(
  field: Field,
  rawValue: FieldValue | undefined,
  errorKey: string,
  errors: DemoValidationErrors,
  ctx: {
    resource?: DemoResourceSpec;
    db: DemoDatabaseView;
    stagedUploads: ReadonlySet<string>;
    existingFiles: ReadonlySet<string>;
    formState: Record<string, unknown>;
    repeaterItem?: Record<string, unknown>;
    repeaterIndex?: [number] | [number, number];
    fieldPath: string;
    dependentResolver?: (path: string) => ((req: { record?: string; form: Record<string, unknown>; item?: Record<string, unknown>; item_index?: [number] | [number, number]; q?: string }, db: DemoDatabaseView) => Choice[]) | undefined;
    recordKey?: string;
  },
): FieldValue {
  const value = rawValue === undefined ? null : rawValue;

  if (field.required) {
    if (field.type === "toggle") {
      // toggle false is a valid boolean value unless required specifically checks non-null; keep boolean
    } else if (isEmptyFieldValue(value) || (typeof value === "string" && value.trim() === "")) {
      addError(errors, errorKey, `Vui lòng nhập ${field.label.toLowerCase()}.`);
      return value;
    }
  }

  if (isEmptyFieldValue(value)) {
    if (field.type === "multi_select" || field.type === "checkbox_list" || field.type === "tags") return [];
    if (field.type === "repeater") return [];
    return field.type === "toggle" ? Boolean(value) : null;
  }

  switch (field.type) {
    case "text":
    case "textarea": {
      if (typeof value !== "string") {
        addError(errors, errorKey, `${field.label} không đúng định dạng chuỗi.`);
        return value;
      }
      const trimmed = value;
      if (field.max_length !== undefined && [...trimmed].length > field.max_length) {
        addError(errors, errorKey, `${field.label} tối đa ${field.max_length} ký tự.`);
      }
      if (field.type === "text" && field.input === "email") {
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed.trim())) {
          addError(errors, errorKey, "Địa chỉ email không đúng định dạng.");
        }
      }
      if (field.type === "text" && (field.vn_format === "phone" || field.vn_format === "phone_with_landline")) {
        const digits = trimmed.replace(/[\s.-]/g, "");
        if (!/^(\+84|0)\d{8,10}$/.test(digits)) {
          addError(errors, errorKey, "Số điện thoại không đúng định dạng.");
        }
      }
      return trimmed;
    }

    case "number":
    case "money": {
      const num = typeof value === "number" ? value : typeof value === "string" && value.trim() !== "" ? Number(value) : NaN;
      if (!Number.isFinite(num)) {
        addError(errors, errorKey, `${field.label} phải là số hợp lệ.`);
        return value;
      }
      if (field.min !== undefined && num < field.min) {
        addError(errors, errorKey, `${field.label} phải từ ${field.min.toLocaleString("vi-VN")} trở lên.`);
      }
      if (field.max !== undefined && num > field.max) {
        addError(errors, errorKey, `${field.label} không vượt quá ${field.max.toLocaleString("vi-VN")}.`);
      }
      return field.type === "money" && !field.decimals ? Math.round(num) : num;
    }

    case "toggle": {
      if (typeof value !== "boolean") {
        addError(errors, errorKey, `${field.label} không hợp lệ.`);
        return false;
      }
      return value;
    }

    case "date": {
      if (typeof value !== "string" || parseDateOnlyMs(value) === null) {
        addError(errors, errorKey, `${field.label} phải theo định dạng YYYY-MM-DD hợp lệ.`);
        return value;
      }
      return value;
    }

    case "datetime": {
      if (typeof value !== "string" || !Number.isFinite(Date.parse(value))) {
        addError(errors, errorKey, `${field.label} không đúng định dạng ngày giờ.`);
        return value;
      }
      return value;
    }

    case "json": {
      if (typeof value !== "string") {
        addError(errors, errorKey, `${field.label} phải là chuỗi JSON.`);
        return value;
      }
      if (new TextEncoder().encode(value).byteLength > 65536) {
        addError(errors, errorKey, `${field.label} vượt quá giới hạn 64 KB.`);
        return value;
      }
      try {
        const parsed: unknown = JSON.parse(value);
        return JSON.stringify(parsed, null, 2);
      } catch {
        addError(errors, errorKey, `${field.label} sai cú pháp JSON.`);
        return value;
      }
    }

    case "select":
    case "radio": {
      if (typeof value !== "string") {
        addError(errors, errorKey, `${field.label} không hợp lệ.`);
        return value;
      }
      if (field.type === "select" && field.options_from_server) {
        const depFn =
          ctx.dependentResolver?.(ctx.fieldPath) ?? ctx.resource?.dependentOptions?.[ctx.fieldPath];
        if (depFn) {
          const choices = depFn(
            {
              record: ctx.recordKey,
              form: ctx.formState,
              item: ctx.repeaterItem,
              item_index: ctx.repeaterIndex,
              q: "",
            },
            ctx.db,
          );
          if (!choices.some((c) => c.value === value)) {
            addError(errors, errorKey, `Giá trị đã chọn cho ${field.label.toLowerCase()} không hợp lệ.`);
          }
        }
        return value;
      }
      if (field.options && field.options.length > 0) {
        if (!field.options.some((opt) => opt.value === value)) {
          addError(errors, errorKey, `Giá trị đã chọn cho ${field.label.toLowerCase()} không hợp lệ.`);
        }
        return value;
      }
      const rel = ctx.resource?.belongsTo?.[field.name];
      if (rel && !ctx.db.find(rel.resource, value)) {
        addError(errors, errorKey, `${field.label} không tồn tại hoặc đã bị xoá.`);
      }
      return value;
    }

    case "multi_select":
    case "checkbox_list":
    case "tags": {
      if (!Array.isArray(value) || value.some((item) => typeof item !== "string")) {
        addError(errors, errorKey, `${field.label} phải là danh sách chuỗi.`);
        return value;
      }
      const arr = value as string[];
      if (arr.length > 100) {
        addError(errors, errorKey, `${field.label} tối đa 100 mục.`);
      }
      if (field.type !== "tags") {
        if (field.min_items !== undefined && arr.length < field.min_items) {
          addError(errors, errorKey, `${field.label} cần chọn ít nhất ${field.min_items} mục.`);
        }
        if (field.max_items !== undefined && arr.length > field.max_items) {
          addError(errors, errorKey, `${field.label} tối đa ${field.max_items} mục.`);
        }
      } else {
        if (field.max_items !== undefined && arr.length > field.max_items) {
          addError(errors, errorKey, `${field.label} tối đa ${field.max_items} thẻ.`);
        }
        if (field.max_tag_length !== undefined && arr.some((tag) => [...tag].length > field.max_tag_length!)) {
          addError(errors, errorKey, `Mỗi thẻ trong ${field.label.toLowerCase()} tối đa ${field.max_tag_length} ký tự.`);
        }
      }
      if (field.type === "multi_select" && field.options_from_server) {
        const depFn =
          ctx.dependentResolver?.(ctx.fieldPath) ?? ctx.resource?.dependentOptions?.[ctx.fieldPath];
        if (depFn) {
          const choices = depFn(
            {
              record: ctx.recordKey,
              form: ctx.formState,
              item: ctx.repeaterItem,
              item_index: ctx.repeaterIndex,
              q: "",
            },
            ctx.db,
          );
          const allowed = new Set(choices.map((c) => c.value));
          if (arr.some((v) => !allowed.has(v))) {
            addError(errors, errorKey, `Lựa chọn trong ${field.label.toLowerCase()} không hợp lệ.`);
          }
        }
      } else if ((field.type === "multi_select" || field.type === "checkbox_list") && field.options) {
        const allowed = new Set(field.options.map((o) => o.value));
        if (arr.some((v) => !allowed.has(v))) {
          addError(errors, errorKey, `Lựa chọn trong ${field.label.toLowerCase()} không hợp lệ.`);
        }
      } else if (field.type === "multi_select") {
        const rel = ctx.resource?.belongsToMany?.[field.name];
        if (rel && arr.some((v) => !ctx.db.find(rel.resource, v))) {
          addError(errors, errorKey, `Mục liên kết trong ${field.label.toLowerCase()} không tồn tại.`);
        }
      }
      return arr;
    }

    case "file_upload": {
      const checkFileToken = (tok: string): boolean => ctx.stagedUploads.has(tok) || ctx.existingFiles.has(tok);
      if (field.multiple) {
        if (!Array.isArray(value) || value.some((v) => typeof v !== "string")) {
          addError(errors, errorKey, `${field.label} không hợp lệ.`);
          return value;
        }
        const list = value as string[];
        if (field.max_files !== undefined && list.length > field.max_files) {
          addError(errors, errorKey, `${field.label} tối đa ${field.max_files} tệp.`);
        }
        if (list.some((tok) => !checkFileToken(tok))) {
          addError(errors, errorKey, `Tệp tải lên cho ${field.label.toLowerCase()} không hợp lệ hoặc đã hết hạn.`);
        }
        return list;
      }
      if (typeof value !== "string" || !checkFileToken(value)) {
        addError(errors, errorKey, `Tệp tải lên cho ${field.label.toLowerCase()} không hợp lệ hoặc đã hết hạn.`);
      }
      return value;
    }

    case "repeater":
      return validateRepeaterField(field, value, errorKey, errors, ctx);
  }
}

function validateRepeaterField(
  field: RepeaterField,
  rawValue: FieldValue,
  errorKey: string,
  errors: DemoValidationErrors,
  ctx: {
    resource?: DemoResourceSpec;
    db: DemoDatabaseView;
    stagedUploads: ReadonlySet<string>;
    existingFiles: ReadonlySet<string>;
    formState: Record<string, unknown>;
    repeaterIndex?: [number] | [number, number];
    fieldPath: string;
    dependentResolver?: (path: string) => ((req: { record?: string; form: Record<string, unknown>; item?: Record<string, unknown>; item_index?: [number] | [number, number]; q?: string }, db: DemoDatabaseView) => Choice[]) | undefined;
    recordKey?: string;
    storedItems?: readonly RepeaterItem[];
  },
): RepeaterItem[] {
  if (!Array.isArray(rawValue) || rawValue.some((it) => !it || typeof it !== "object" || Array.isArray(it))) {
    addError(errors, errorKey, `${field.label} phải là danh sách mục hợp lệ.`);
    return [];
  }
  const items = rawValue as RepeaterItem[];
  const maxItems = field.max_items ?? 200;
  const minItems = field.min_items ?? (field.required ? 1 : 0);
  if (items.length < minItems) {
    addError(errors, errorKey, `${field.label} cần ít nhất ${minItems} mục.`);
  }
  if (items.length > maxItems) {
    addError(errors, errorKey, `${field.label} tối đa ${maxItems} mục.`);
  }

  const storedByKey = new Map<string, RepeaterItem>();
  if (field.item_key && ctx.storedItems) {
    for (const prev of ctx.storedItems) {
      const k = prev[field.item_key];
      if (typeof k === "string" && k.length > 0) storedByKey.set(k, prev);
    }
  }

  const seenKeys = new Set<string>();
  const normalized: RepeaterItem[] = [];

  items.forEach((rawItem, idx) => {
    let matchedOld: RepeaterItem | undefined;
    if (field.item_key && ctx.recordKey !== undefined) {
      const k = rawItem[field.item_key];
      if (typeof k === "string" && k.length > 0) {
        if (seenKeys.has(k)) {
          addError(errors, `${errorKey}.${idx}`, "Khoá mục lặp bị trùng.");
        }
        seenKeys.add(k);
        matchedOld = storedByKey.get(k);
      }
    }

    const mergedSub: Record<string, unknown> = {};
    for (const sub of field.fields) {
      const oldVal = matchedOld ? matchedOld[sub.name] : defaultValueForField(sub);
      mergedSub[sub.name] = sub.disabled ? oldVal : (rawItem[sub.name] !== undefined ? rawItem[sub.name] : oldVal);
    }
    const { visible, disabled, effectiveState } = computeFieldVisibilityAndLock(field.fields, mergedSub);
    const outItem: RepeaterItem = {};
    if (field.item_key && matchedOld && typeof matchedOld[field.item_key] === "string") {
      outItem[field.item_key] = matchedOld[field.item_key]!;
    }
    if (field.lock_field) {
      outItem[field.lock_field] = matchedOld ? Boolean(matchedOld[field.lock_field]) : false;
    }

    const nextIdx: [number] | [number, number] = ctx.repeaterIndex ? [ctx.repeaterIndex[0], idx] : [idx];
    for (const sub of field.fields) {
      if (!visible.has(sub.name)) continue;
      if (disabled.has(sub.name)) {
        if (matchedOld && matchedOld[sub.name] !== undefined) {
          outItem[sub.name] = matchedOld[sub.name]!;
        } else if (sub.default !== undefined) {
          outItem[sub.name] = Array.isArray(sub.default) ? [...(sub.default as string[])] : sub.default;
        }
        continue;
      }
      const subVal = validateScalarFieldRules(
        sub,
        effectiveState[sub.name] as FieldValue | undefined,
        `${errorKey}.${idx}.${sub.name}`,
        errors,
        {
          ...ctx,
          repeaterItem: effectiveState,
          repeaterIndex: nextIdx,
          fieldPath: `${ctx.fieldPath}.${sub.name}`,
        },
      );
      outItem[sub.name] = subVal as Scalar | string[] | RepeaterItem[];
    }
    normalized.push(outItem);
  });

  if (field.item_key && field.lock_field && ctx.storedItems) {
    for (const prev of ctx.storedItems) {
      if (prev[field.lock_field] === true) {
        const k = prev[field.item_key];
        if (typeof k === "string" && !seenKeys.has(k)) {
          addError(errors, errorKey, "Không thể xoá mục đã khoá.");
          break;
        }
      }
    }
  }

  return normalized;
}

export function validateAndNormalizeFormInput(options: {
  fields: readonly Field[];
  input: Record<string, unknown>;
  mode: "create" | "update";
  current?: DemoStoredRecord;
  resource?: DemoResourceSpec;
  db: DemoDatabaseView;
  stagedUploads: ReadonlySet<string>;
  dependentResolver?: (path: string) => ((req: { record?: string; form: Record<string, unknown>; item?: Record<string, unknown>; item_index?: [number] | [number, number]; q?: string }, db: DemoDatabaseView) => Choice[]) | undefined;
}): { ok: true; data: Record<string, FieldValue> } | { ok: false; errors: DemoValidationErrors } {
  const { fields, input, mode, current, resource, db, stagedUploads, dependentResolver } = options;

  const baseState: Record<string, unknown> = {};
  for (const field of fields) {
    const fallback = mode === "update" && current ? (current[field.name] ?? null) : defaultValueForField(field);
    if (field.disabled) {
      baseState[field.name] = fallback;
    } else if (Object.prototype.hasOwnProperty.call(input, field.name)) {
      baseState[field.name] = input[field.name];
    } else {
      baseState[field.name] = fallback;
    }
  }

  const { visible, disabled, effectiveState } = computeFieldVisibilityAndLock(fields, baseState);
  const errors: DemoValidationErrors = {};
  const data: Record<string, FieldValue> = {};

  const existingFiles = new Set<string>();
  if (current) {
    for (const field of fields) {
      if (field.type === "file_upload") {
        const prev = current[field.name];
        if (typeof prev === "string" && prev) existingFiles.add(prev);
        else if (Array.isArray(prev)) {
          for (const item of prev) if (typeof item === "string" && item) existingFiles.add(item);
        }
      }
    }
  }

  for (const field of fields) {
    if (!visible.has(field.name)) {
      if (mode === "update" && current && current[field.name] !== undefined) {
        data[field.name] = structuredClone(current[field.name]!);
      } else {
        data[field.name] = defaultValueForField(field);
      }
      continue;
    }
    if (disabled.has(field.name)) {
      if (mode === "update" && current && current[field.name] !== undefined) {
        data[field.name] = structuredClone(current[field.name]!);
      } else {
        data[field.name] = defaultValueForField(field);
      }
      continue;
    }

    const storedItems =
      field.type === "repeater" && mode === "update" && current && Array.isArray(current[field.name])
        ? (current[field.name] as RepeaterItem[])
        : undefined;

    if (field.type === "repeater") {
      data[field.name] = validateRepeaterField(
        field,
        (effectiveState[field.name] as FieldValue | undefined) ?? [],
        field.name,
        errors,
        {
          resource,
          db,
          stagedUploads,
          existingFiles,
          formState: effectiveState,
          fieldPath: field.name,
          dependentResolver,
          recordKey: current?._key,
          storedItems,
        },
      );
      continue;
    }

    data[field.name] = validateScalarFieldRules(
      field,
      effectiveState[field.name] as FieldValue | undefined,
      field.name,
      errors,
      {
        resource,
        db,
        stagedUploads,
        existingFiles,
        formState: effectiveState,
        fieldPath: field.name,
        dependentResolver,
        recordKey: current?._key,
      },
    );
  }

  if (Object.keys(errors).length === 0 && resource?.validate) {
    const customErrors = resource.validate(data, { mode, current, db });
    if (customErrors && Object.keys(customErrors).length > 0) {
      return { ok: false, errors: customErrors };
    }
  }

  if (Object.keys(errors).length > 0) {
    return { ok: false, errors };
  }

  const finalData = resource?.beforeSave ? resource.beforeSave(data, { mode, current, db }) : data;
  return { ok: true, data: finalData };
}

export function validateInlineCellValue(
  spec: EditableCellSpec,
  columnName: string,
  columnLabel: string,
  rawValue: unknown,
): { ok: true; value: Scalar } | { ok: false; errors: DemoValidationErrors } {
  if (
    rawValue !== null &&
    typeof rawValue !== "string" &&
    typeof rawValue !== "number" &&
    typeof rawValue !== "boolean"
  ) {
    return { ok: false, errors: { [columnName]: [`${columnLabel} không đúng kiểu dữ liệu.`] } };
  }
  const value = rawValue as Scalar;
  // A switch is on or off, never empty.
  if (spec.kind === "toggle") {
    if (typeof value === "boolean") return { ok: true, value };
    return { ok: false, errors: { [columnName]: ["Giá trị phải là đúng hoặc sai."] } };
  }
  if (spec.required && (value === null || (typeof value === "string" && value.trim() === ""))) {
    return { ok: false, errors: { [columnName]: [`Vui lòng nhập ${columnLabel.toLowerCase()}.`] } };
  }
  if (value === null || value === "") {
    return { ok: true, value: null };
  }

  switch (spec.kind) {
    case "text": {
      if (typeof value !== "string") {
        return { ok: false, errors: { [columnName]: [`${columnLabel} phải là chuỗi.`] } };
      }
      if (spec.max_length !== undefined && [...value].length > spec.max_length) {
        return { ok: false, errors: { [columnName]: [`${columnLabel} tối đa ${spec.max_length} ký tự.`] } };
      }
      return { ok: true, value };
    }
    case "number":
    case "money": {
      const num = typeof value === "number" ? value : Number(value);
      if (!Number.isFinite(num)) {
        return { ok: false, errors: { [columnName]: [`${columnLabel} phải là số hợp lệ.`] } };
      }
      if (spec.min !== undefined && num < spec.min) {
        return { ok: false, errors: { [columnName]: [`${columnLabel} tối thiểu ${spec.min}.`] } };
      }
      if (spec.max !== undefined && num > spec.max) {
        return { ok: false, errors: { [columnName]: [`${columnLabel} tối đa ${spec.max}.`] } };
      }
      return { ok: true, value: spec.kind === "money" ? Math.round(num) : num };
    }
    case "select": {
      if (typeof value !== "string" || (spec.options && !spec.options.some((o) => o.value === value))) {
        return { ok: false, errors: { [columnName]: [`Lựa chọn cho ${columnLabel.toLowerCase()} không hợp lệ.`] } };
      }
      return { ok: true, value };
    }
  }
}
