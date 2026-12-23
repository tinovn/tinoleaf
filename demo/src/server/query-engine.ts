// Generic table query pipeline (`_rows`, `_relations/.../_rows`, `_pages/.../_tables/...`, `_export`, `TableWidget`):
// scoped records -> trashed -> preset tab -> accent-insensitive search (?q=) -> filters (?filter[...]=) ->
// sentence-based FilterQuery (?rules=) -> summaries -> sorting (including belongs_to) -> pagination -> Row projection.
import { isSafeLinkUrl, isSafeSameOriginUrl } from "@renderer/router";
import type {
  Column,
  ColumnSummaryValue,
  FilterFieldSpec,
  FilterQuery,
  FilterRule,
  Row,
  RowCan,
  Rows,
  Scalar,
  Table,
} from "@renderer/schema";
import { addDays, isWithinDateRange, parseDateOnlyMs, toHoChiMinhDate, todayInHoChiMinh } from "../data/dates";
import { foldVi } from "../data/vietnamese";
import type {
  DemoDatabaseView,
  DemoResourceSpec,
  DemoStoredRecord,
  DemoValidationErrors,
} from "../industries/types";
import { collectFormFields, computeFieldVisibilityAndLock } from "./form-validator";
import { computeRecordVersion } from "./version-hash";

export function resolveRecordCellValue(
  record: DemoStoredRecord,
  fieldName: string,
  resource: DemoResourceSpec | undefined,
  db: DemoDatabaseView,
  options?: { masked?: boolean },
): Scalar {
  const rel = resource?.belongsTo?.[fieldName];
  if (rel && fieldName.includes(".")) {
    const fkField = rel.foreignKey ?? fieldName.split(".")[0]!;
    return db.relatedTitle(rel.resource, record[fkField], rel.titleField);
  }
  const raw = record[fieldName];
  let scalar: Scalar;
  if (raw === undefined || raw === null) scalar = null;
  else if (typeof raw === "string" || typeof raw === "number" || typeof raw === "boolean") scalar = raw;
  else if (Array.isArray(raw)) scalar = raw.map((item) => (typeof item === "string" ? item : JSON.stringify(item))).join(", ");
  else scalar = String(raw);

  if (options?.masked && scalar !== null && resource?.maskColumn?.[fieldName]) {
    return resource.maskColumn[fieldName]!(scalar);
  }
  return scalar;
}

function compareKeysAsc(aKey: string, bKey: string): number {
  const aNum = Number(aKey);
  const bNum = Number(bKey);
  if (Number.isFinite(aNum) && Number.isFinite(bNum) && String(aNum) === aKey && String(bNum) === bKey) {
    return aNum - bNum;
  }
  return aKey.localeCompare(bKey, "vi");
}

function compareScalars(a: Scalar, b: Scalar): number {
  if (typeof a === "number" && typeof b === "number") return a - b;
  if (typeof a === "boolean" && typeof b === "boolean") return Number(a) - Number(b);
  return String(a).localeCompare(String(b), "vi", { numeric: true, sensitivity: "base" });
}

function evaluateRule(
  rule: FilterRule,
  spec: FilterFieldSpec,
  record: DemoStoredRecord,
  resource: DemoResourceSpec | undefined,
  db: DemoDatabaseView,
): boolean {
  const rel = resource?.belongsTo?.[rule.field];
  let raw: Scalar;
  if (rel && !rule.field.includes(".") && spec.kind === "select") {
    const fkVal = record[rel.foreignKey ?? rule.field];
    raw = typeof fkVal === "string" || typeof fkVal === "number" ? String(fkVal) : null;
  } else {
    raw = resolveRecordCellValue(record, rule.field, resource, db, { masked: false });
  }

  const isEmpty = raw === null || raw === undefined || (spec.kind === "text" && raw === "");
  if (rule.op === "is_empty") return isEmpty;
  if (rule.op === "is_not_empty") return !isEmpty;
  if (isEmpty) return false;

  switch (spec.kind) {
    case "text": {
      const cell = foldVi(raw);
      const target = foldVi(rule.value);
      if (rule.op === "contains") return cell.includes(target);
      if (rule.op === "eq") return String(raw) === String(rule.value ?? "");
      if (rule.op === "neq") return String(raw) !== String(rule.value ?? "");
      return false;
    }
    case "select": {
      if (rule.op === "eq") return String(raw) === String(rule.value ?? "");
      if (rule.op === "neq") return String(raw) !== String(rule.value ?? "");
      return false;
    }
    case "boolean": {
      const target = rule.value === true || rule.value === "true";
      return rule.op === "eq" ? Boolean(raw) === target : false;
    }
    case "number":
    case "money": {
      const num = typeof raw === "number" ? raw : Number(raw);
      const v1 = typeof rule.value === "number" ? rule.value : Number(rule.value);
      if (!Number.isFinite(num) || !Number.isFinite(v1)) return false;
      switch (rule.op) {
        case "eq":
          return num === v1;
        case "neq":
          return num !== v1;
        case "gt":
          return num > v1;
        case "gte":
          return num >= v1;
        case "lt":
          return num < v1;
        case "lte":
          return num <= v1;
        case "between": {
          const v2 = typeof rule.value_to === "number" ? rule.value_to : Number(rule.value_to);
          return Number.isFinite(v2) && num >= v1 && num <= v2;
        }
        default:
          return false;
      }
    }
    case "date": {
      const d = toHoChiMinhDate(raw);
      if (!d) return false;
      const today = todayInHoChiMinh();
      if (rule.op === "today") return d === today;
      if (rule.op === "past") return d < today;
      if (rule.op === "upcoming") return d >= today;
      if (rule.op === "next_days") return d >= today && d <= addDays(today, Number(rule.value));
      const v1 = typeof rule.value === "string" ? rule.value : "";
      if (!v1) return false;
      switch (rule.op) {
        case "eq":
          return d === v1;
        case "neq":
          return d !== v1;
        case "gt":
          return d > v1;
        case "gte":
          return d >= v1;
        case "lt":
          return d < v1;
        case "lte":
          return d <= v1;
        case "between": {
          const v2 = typeof rule.value_to === "string" ? rule.value_to : "";
          return Boolean(v2) && d >= v1 && d <= v2;
        }
        default:
          return false;
      }
    }
  }
}

function validateAndParseFilterQuery(
  rawRules: string,
  table: Table,
): { ok: true; query: FilterQuery } | { ok: false; errors: DemoValidationErrors } {
  if (new TextEncoder().encode(rawRules).byteLength > 2048) {
    return { ok: false, errors: { rules: ["Bộ lọc nâng cao vượt quá 2 KB."] } };
  }
  if (!table.advanced_filters || table.advanced_filters.length === 0) {
    return { ok: false, errors: { rules: ["Bảng này không bật bộ lọc nâng cao."] } };
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawRules);
  } catch {
    return { ok: false, errors: { rules: ["Chuỗi JSON bộ lọc nâng cao không hợp lệ."] } };
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    return { ok: false, errors: { rules: ["Cấu trúc bộ lọc nâng cao không hợp lệ."] } };
  }
  const obj = parsed as { match?: unknown; rules?: unknown };
  if (obj.match !== "all" && obj.match !== "any") {
    return { ok: false, errors: { rules: [" Chế độ kết hợp điều kiện không hợp lệ."] } };
  }
  if (!Array.isArray(obj.rules) || obj.rules.length < 1 || obj.rules.length > 10) {
    return { ok: false, errors: { rules: ["Bộ lọc nâng cao cần từ 1 đến 10 điều kiện."] } };
  }

  const fieldMap = new Map<string, FilterFieldSpec>(table.advanced_filters.map((f) => [f.name, f]));
  const allowedOps: Record<FilterFieldSpec["kind"], ReadonlySet<string>> = {
    text: new Set(["eq", "neq", "contains", "is_empty", "is_not_empty"]),
    number: new Set(["eq", "neq", "gt", "gte", "lt", "lte", "between", "is_empty", "is_not_empty"]),
    money: new Set(["eq", "neq", "gt", "gte", "lt", "lte", "between", "is_empty", "is_not_empty"]),
    date: new Set([
      "eq", "neq", "gt", "gte", "lt", "lte", "between", "is_empty", "is_not_empty",
      "today", "past", "upcoming", "next_days",
    ]),
    select: new Set(["eq", "neq", "is_empty", "is_not_empty"]),
    boolean: new Set(["eq"]),
  };

  for (const item of obj.rules) {
    if (!item || typeof item !== "object" || Array.isArray(item)) {
      return { ok: false, errors: { rules: ["Điều kiện lọc không hợp lệ."] } };
    }
    const r = item as { field?: unknown; op?: unknown; value?: unknown; value_to?: unknown };
    if (typeof r.field !== "string" || typeof r.op !== "string") {
      return { ok: false, errors: { rules: ["Thiếu tên trường hoặc toán tử lọc."] } };
    }
    const spec = fieldMap.get(r.field);
    if (!spec || !allowedOps[spec.kind].has(r.op)) {
      return { ok: false, errors: { rules: [`Trường hoặc toán tử lọc '${r.field}' không hợp lệ.`] } };
    }
    if (typeof r.value === "string" && [...r.value].length > 200) {
      return { ok: false, errors: { rules: ["Giá trị điều kiện tối đa 200 ký tự."] } };
    }
    if (r.op === "next_days") {
      if (typeof r.value !== "number" || !Number.isInteger(r.value) || r.value < 1 || r.value > 3650) {
        return { ok: false, errors: { rules: ["Số ngày phải là số nguyên từ 1 đến 3650."] } };
      }
    } else if (!["is_empty", "is_not_empty", "today", "past", "upcoming"].includes(r.op)) {
      if (r.value === undefined || r.value === null || r.value === "") {
        return { ok: false, errors: { rules: ["Thiếu giá trị so sánh cho điều kiện lọc."] } };
      }
      if (spec.kind === "select" && spec.options && !spec.options.some((o) => o.value === String(r.value))) {
        return { ok: false, errors: { rules: ["Giá trị chọn trong điều kiện lọc không hợp lệ."] } };
      }
      if (spec.kind === "date") {
        if (typeof r.value !== "string" || parseDateOnlyMs(r.value) === null) {
          return { ok: false, errors: { rules: ["Ngày trong điều kiện lọc không hợp lệ."] } };
        }
      }
      if (r.op === "between") {
        if (r.value_to === undefined || r.value_to === null || r.value_to === "") {
          return { ok: false, errors: { rules: ["Điều kiện khoảng cần đủ giá trị đầu và cuối."] } };
        }
        if (spec.kind === "date") {
          if (typeof r.value_to !== "string" || parseDateOnlyMs(r.value_to) === null || String(r.value) > r.value_to) {
            return { ok: false, errors: { rules: ["Khoảng ngày trong điều kiện lọc không hợp lệ."] } };
          }
        } else if (Number(r.value) > Number(r.value_to)) {
          return { ok: false, errors: { rules: ["Giá trị bắt đầu không được lớn hơn giá trị kết thúc."] } };
        }
      }
    }
  }

  return { ok: true, query: parsed as FilterQuery };
}

export interface QueryRowsOptions {
  readonly panelId: string;
  readonly basePath: string;
  readonly table: Table;
  readonly resource?: DemoResourceSpec;
  readonly sourceRecords: readonly DemoStoredRecord[];
  readonly searchParams: URLSearchParams;
  readonly db: DemoDatabaseView;
  readonly allowInlineEdit?: boolean;
  readonly allowVersion?: boolean;
  readonly allowTabs?: boolean;
}

export function filterAndSortRecords(
  options: Omit<QueryRowsOptions, "panelId" | "basePath" | "allowInlineEdit" | "allowVersion">,
): { ok: true; records: DemoStoredRecord[] } | { ok: false; errors: DemoValidationErrors } {
  const { table, resource, sourceRecords, searchParams, db, allowTabs = true } = options;

  // 1. Soft-delete trashed filter
  const rawTrashed = searchParams.get("trashed");
  if (rawTrashed !== null && rawTrashed !== "" && rawTrashed !== "without") {
    if (!table.soft_deletes || (rawTrashed !== "with" && rawTrashed !== "only")) {
      return { ok: false, errors: { trashed: ["Chế độ thùng rác không hợp lệ cho bảng này."] } };
    }
  }
  const trashedMode = rawTrashed || "without";
  let rows = sourceRecords.filter((rec) => {
    const isTrashed = Boolean(rec._trashed);
    if (trashedMode === "only") return isTrashed;
    if (trashedMode === "with") return true;
    return !isTrashed;
  });

  // 2. Preset tab (?tab=)
  const rawTab = searchParams.get("tab");
  if (rawTab !== null && rawTab !== "") {
    if (!allowTabs || !table.tabs || !table.tabs.some((t) => t.slug === rawTab)) {
      return { ok: false, errors: { tab: ["Lối tắt lọc không tồn tại trên bảng này."] } };
    }
  }
  if (allowTabs && table.tabs && table.tabs.length > 0) {
    const activeTabSlug = rawTab && rawTab !== "" ? rawTab : table.default_tab;
    if (activeTabSlug) {
      const tabSpec = table.tabs.find((t) => t.slug === activeTabSlug);
      if (tabSpec && !tabSpec.is_all) {
        const pred = resource?.tabFilter?.[activeTabSlug];
        if (pred) rows = rows.filter((rec) => pred(rec, db));
      }
    }
  }

  // 3. Search (?q=)
  const rawQ = searchParams.get("q");
  if (rawQ !== null) {
    const trimmedQ = rawQ.trim();
    if ([...trimmedQ].length > 100) {
      return { ok: false, errors: { q: ["Từ khoá tìm kiếm tối đa 100 ký tự."] } };
    }
    if (trimmedQ.length > 0) {
      const needle = foldVi(trimmedQ);
      const searchableCols = table.columns.filter((c) => c.searchable);
      rows = rows.filter((rec) =>
        searchableCols.some((col) => {
          const val = resolveRecordCellValue(rec, col.name, resource, db, { masked: false });
          return val !== null && foldVi(val).includes(needle);
        }),
      );
    }
  }

  // 4. Declared filters (?filter[name]=...)
  const filterSpecs = new Map((table.filters ?? []).map((f) => [f.name, f]));
  for (const [paramKey, paramVal] of searchParams.entries()) {
    const match = /^filter\[(.+)\]$/.exec(paramKey);
    if (!match) continue;
    const name = match[1]!;
    const spec = filterSpecs.get(name);
    if (!spec) {
      return { ok: false, errors: { [`filter.${name}`]: ["Bộ lọc không được khai báo trên bảng."] } };
    }
    if (paramVal === "" || (spec.type === "date_range" && paramVal === "..")) {
      continue;
    }

    if (spec.type === "select") {
      if (spec.options && spec.options.length > 0 && !spec.options.some((o) => o.value === paramVal)) {
        return { ok: false, errors: { [`filter.${name}`]: ["Giá trị lọc không hợp lệ."] } };
      }
      const fkField = resource?.belongsTo?.[name]?.foreignKey ?? name;
      rows = rows.filter((rec) => {
        const current = rec[fkField];
        if (Array.isArray(current)) return (current as unknown[]).includes(paramVal);
        return String(current ?? "") === paramVal;
      });
    } else if (spec.type === "ternary") {
      if (paramVal !== "true" && paramVal !== "false") {
        return { ok: false, errors: { [`filter.${name}`]: ["Giá trị lọc đúng/sai không hợp lệ."] } };
      }
      const expected = paramVal === "true";
      rows = rows.filter((rec) => Boolean(rec[name]) === expected);
    } else if (spec.type === "month") {
      rows = rows.filter((rec) => rec[name] === paramVal);
    } else if (spec.type === "date_range") {
      const sepIdx = paramVal.indexOf("..");
      if (sepIdx < 0) {
        return { ok: false, errors: { [`filter.${name}`]: ["Khoảng ngày phải có định dạng từ..đến."] } };
      }
      const fromPart = paramVal.slice(0, sepIdx);
      const toPart = paramVal.slice(sepIdx + 2);
      if (fromPart && parseDateOnlyMs(fromPart) === null) {
        return { ok: false, errors: { [`filter.${name}`]: ["Ngày bắt đầu không hợp lệ."] } };
      }
      if (toPart && parseDateOnlyMs(toPart) === null) {
        return { ok: false, errors: { [`filter.${name}`]: ["Ngày kết thúc không hợp lệ."] } };
      }
      if (fromPart && toPart && fromPart > toPart) {
        return { ok: false, errors: { [`filter.${name}`]: ["Ngày bắt đầu không được sau ngày kết thúc."] } };
      }
      const minBound = fromPart || "0000-01-01";
      const maxBound = toPart || "9999-12-31";
      rows = rows.filter((rec) => isWithinDateRange(rec[name], minBound, maxBound));
    }
  }

  // 5. Sentence-based advanced filters (?rules=)
  const rawRules = searchParams.get("rules");
  if (rawRules !== null && rawRules.trim() !== "") {
    const parsedRules = validateAndParseFilterQuery(rawRules, table);
    if (!parsedRules.ok) return parsedRules;
    const fieldMap = new Map((table.advanced_filters ?? []).map((f) => [f.name, f]));
    const { match, rules } = parsedRules.query;
    rows = rows.filter((rec) => {
      const evalOne = (r: FilterRule) => evaluateRule(r, fieldMap.get(r.field)!, rec, resource, db);
      return match === "all" ? rules.every(evalOne) : rules.some(evalOne);
    });
  }

  // 6. Sorting (?sort=&dir=)
  const rawSort = searchParams.get("sort");
  const rawDir = searchParams.get("dir");
  if (rawDir !== null && rawDir !== "" && rawDir !== "asc" && rawDir !== "desc") {
    return { ok: false, errors: { dir: ["Chiều sắp xếp phải là asc hoặc desc."] } };
  }
  if (rawSort !== null && rawSort !== "") {
    const col = table.columns.find((c) => c.name === rawSort && c.sortable);
    if (!col) {
      return { ok: false, errors: { sort: [`Cột '${rawSort}' không hỗ trợ sắp xếp.`] } };
    }
    const dirMul = rawDir === "desc" ? -1 : 1;
    rows = [...rows].sort((a, b) => {
      const va = resolveRecordCellValue(a, col.name, resource, db, { masked: false });
      const vb = resolveRecordCellValue(b, col.name, resource, db, { masked: false });
      // Null values always sink to the end in both directions, with _key asc tie-breaker.
      if (va === null && vb === null) return compareKeysAsc(a._key, b._key);
      if (va === null) return 1;
      if (vb === null) return -1;
      const cmp = compareScalars(va, vb) * dirMul;
      return cmp !== 0 ? cmp : compareKeysAsc(a._key, b._key);
    });
  } else if (table.reorderable) {
    rows = [...rows].sort((a, b) => {
      const oa = a._order ?? (Number(a._key) || 0);
      const ob = b._order ?? (Number(b._key) || 0);
      return oa !== ob ? oa - ob : compareKeysAsc(a._key, b._key);
    });
  } else if (table.default_sort) {
    const { column, direction } = table.default_sort;
    const dirMul = direction === "desc" ? -1 : 1;
    rows = [...rows].sort((a, b) => {
      const va = resolveRecordCellValue(a, column, resource, db, { masked: false });
      const vb = resolveRecordCellValue(b, column, resource, db, { masked: false });
      if (va === null && vb === null) return compareKeysAsc(a._key, b._key);
      if (va === null) return 1;
      if (vb === null) return -1;
      const cmp = compareScalars(va, vb) * dirMul;
      return cmp !== 0 ? cmp : compareKeysAsc(a._key, b._key);
    });
  } else {
    rows = [...rows].sort((a, b) => compareKeysAsc(b._key, a._key));
  }

  return { ok: true, records: rows };
}

export function computeTableSummaries(
  columns: readonly Column[],
  records: readonly DemoStoredRecord[],
  resource: DemoResourceSpec | undefined,
  db: DemoDatabaseView,
): Record<string, ColumnSummaryValue> | undefined {
  if (records.length === 0) return undefined;
  const out: Record<string, ColumnSummaryValue> = {};

  for (const col of columns) {
    if ((col.type !== "number" && col.type !== "money") || !col.summaries) continue;
    const nums: number[] = [];
    for (const rec of records) {
      const val = resolveRecordCellValue(rec, col.name, resource, db, { masked: false });
      if (typeof val === "number" && Number.isFinite(val)) nums.push(val);
    }
    if (nums.length === 0) continue;
    const entry: ColumnSummaryValue = {};
    const sum = nums.reduce((acc, n) => acc + n, 0);
    for (const kind of col.summaries) {
      if (kind === "sum") entry.sum = sum;
      else if (kind === "avg") entry.avg = col.type === "money" && !col.decimals ? Math.round(sum / nums.length) : sum / nums.length;
      else if (kind === "min") entry.min = Math.min(...nums);
      else if (kind === "max") entry.max = Math.max(...nums);
    }
    if (Object.keys(entry).length > 0) {
      out[col.name] = entry;
    }
  }

  return Object.keys(out).length > 0 ? out : undefined;
}

export function projectRow(options: {
  panelId: string;
  basePath: string;
  record: DemoStoredRecord;
  columns: readonly Column[];
  table?: Table;
  resource?: DemoResourceSpec;
  db: DemoDatabaseView;
  allowInlineEdit?: boolean;
  allowVersion?: boolean;
}): Row {
  const { panelId, basePath, record, columns, table, resource, db, allowInlineEdit = false, allowVersion = false } = options;
  const isTrashed = Boolean(record._trashed);
  const customOverride = resource?.canRecord?.(record, db) ?? {};
  const baseCanUpdate = !isTrashed && (customOverride.update ?? resource?.can?.update ?? true);
  const baseCanDelete = !isTrashed && (customOverride.delete ?? resource?.can?.delete ?? true);
  const baseCanView = customOverride.view ?? resource?.can?.view ?? true;

  const hasViewAction = Boolean(
    table?.quick_view || table?.actions?.some((a) => a.type === "view"),
  );
  const customRowActions = (table?.actions ?? []).filter(
    (a): a is Extract<typeof a, { type: "custom" }> => a.type === "custom",
  );

  const rawActionUrls = !isTrashed ? resource?.rowActionUrls?.(record, basePath) : undefined;
  const safeActionUrls: Record<string, string> = {};
  let actionsCan: Record<string, boolean> | undefined;

  if (customRowActions.length > 0) {
    actionsCan = {};
    for (const act of customRowActions) {
      if (isTrashed) {
        actionsCan[act.name] = false;
        continue;
      }
      const permitted = customOverride.actions?.[act.name] ?? true;
      if (act.link) {
        const candidateUrl = rawActionUrls?.[act.name];
        if (permitted && isSafeLinkUrl(candidateUrl)) {
          actionsCan[act.name] = true;
          safeActionUrls[act.name] = candidateUrl;
        } else {
          actionsCan[act.name] = false;
        }
      } else {
        actionsCan[act.name] = permitted;
      }
    }
  }

  let editableColumns: [string, ...string[]] | undefined;
  if (allowInlineEdit && baseCanUpdate && !isTrashed && table) {
    const editableCandidates = columns.filter(
      (c): c is Extract<Column, { editable?: unknown }> => "editable" in c && Boolean(c.editable),
    );
    if (editableCandidates.length > 0) {
      const formFields = collectFormFields(resource?.form);
      const { visible, disabled } = computeFieldVisibilityAndLock(formFields, record);
      const formFieldSet = new Set(formFields.map((f) => f.name));
      const allowedNames = editableCandidates
        .map((c) => c.name)
        .filter((name) => !formFieldSet.has(name) || (visible.has(name) && !disabled.has(name)));
      if (allowedNames.length > 0) {
        editableColumns = [allowedNames[0]!, ...allowedNames.slice(1)];
      }
    }
  }

  const rowCan: RowCan = {
    update: baseCanUpdate,
    delete: baseCanDelete,
    ...(hasViewAction ? { view: baseCanView } : {}),
    ...(isTrashed && (customOverride.restore ?? resource?.can?.restore ?? true) ? { restore: true } : {}),
    ...(isTrashed && (customOverride.force_delete ?? resource?.can?.forceDelete ?? true) ? { force_delete: true } : {}),
    ...(isTrashed ? { trashed: true } : {}),
    ...(actionsCan ? { actions: actionsCan } : {}),
    ...(editableColumns ? { editable_columns: editableColumns } : {}),
  };

  const row: Row = {
    _key: record._key,
    _can: rowCan,
  };

  if (allowVersion && resource?.conflictCheck && !isTrashed) {
    row._version = computeRecordVersion(panelId, resource.slug, record);
  }

  const rawMedia = resource?.rowMedia?.(record);
  if (rawMedia) {
    const cleanMedia: Record<string, string> = {};
    for (const col of columns) {
      if (col.type === "image" && isSafeSameOriginUrl(rawMedia[col.name])) {
        cleanMedia[col.name] = rawMedia[col.name]!;
      }
    }
    if (Object.keys(cleanMedia).length > 0) row.media = cleanMedia;
  }

  const rawUrls = resource?.rowUrls?.(record, basePath);
  if (rawUrls) {
    const cleanUrls: Record<string, string> = {};
    for (const col of columns) {
      if (col.type === "text" && col.link && isSafeLinkUrl(rawUrls[col.name])) {
        cleanUrls[col.name] = rawUrls[col.name]!;
      }
    }
    if (Object.keys(cleanUrls).length > 0) row._urls = cleanUrls;
  }

  if (Object.keys(safeActionUrls).length > 0) {
    row._action_urls = safeActionUrls;
  }

  for (const col of columns) {
    row[col.name] = resolveRecordCellValue(record, col.name, resource, db, { masked: col.type === "text" && col.masked });
    if (col.type === "text" && col.description) {
      row[col.description] = resolveRecordCellValue(record, col.description, resource, db, { masked: false });
    }
  }

  return row;
}

export function queryTableRows(
  options: QueryRowsOptions,
): { ok: true; rows: Rows } | { ok: false; errors: DemoValidationErrors } {
  const filtered = filterAndSortRecords(options);
  if (!filtered.ok) return filtered;

  const { panelId, basePath, table, resource, searchParams, db, allowInlineEdit, allowVersion } = options;
  const summaries = computeTableSummaries(table.columns, filtered.records, resource, db);

  const requestedPerPage = Number(searchParams.get("per_page"));
  const perPage = [10, 25, 50, 100].includes(requestedPerPage) ? requestedPerPage : (table.per_page ?? 25);
  const total = filtered.records.length;
  const lastPage = Math.max(1, Math.ceil(total / perPage));
  const rawPage = Number(searchParams.get("page"));
  const currentPage = Number.isFinite(rawPage) && rawPage >= 1 ? Math.min(Math.trunc(rawPage), lastPage) : 1;

  const slice = filtered.records.slice((currentPage - 1) * perPage, currentPage * perPage);
  const data = slice.map((record) =>
    projectRow({
      panelId,
      basePath,
      record,
      columns: table.columns,
      table,
      resource,
      db,
      allowInlineEdit,
      allowVersion,
    }),
  );

  const from = data.length > 0 ? (currentPage - 1) * perPage + 1 : null;
  const to = from !== null ? from + data.length - 1 : null;

  return {
    ok: true,
    rows: {
      current_page: currentPage,
      data,
      from,
      to,
      last_page: lastPage,
      per_page: perPage,
      total,
      ...(summaries ? { summaries } : {}),
    },
  };
}
