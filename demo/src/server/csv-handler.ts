// In-memory CSV export (UTF-8 BOM + formula-injection neutralization), template download, and transactional CSV import.
import type { CsvImportFailed, CsvImportResult, CsvImportRowError, FieldValue } from "@renderer/schema";
import type { DemoDatabaseView, DemoResourceSpec, DemoStoredRecord } from "../industries/types";
import { collectFormFields, validateAndNormalizeFormInput } from "./form-validator";
import { filterAndSortRecords, resolveRecordCellValue } from "./query-engine";

const FORMULA_TRIGGER = /^[=+\-@\t\r]/;
const PURE_NUMBER = /^[+-]?\d+(?:[.,]\d+)?$/;

export function escapeCsvCell(raw: unknown): string {
  if (raw === null || raw === undefined) return "";
  let str = String(raw);
  if (FORMULA_TRIGGER.test(str) && !PURE_NUMBER.test(str)) {
    str = `'${str}`;
  }
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function buildCsvExportResponse(options: {
  resource: DemoResourceSpec;
  sourceRecords: readonly DemoStoredRecord[];
  searchParams: URLSearchParams;
  db: DemoDatabaseView;
}): Response {
  const { resource, sourceRecords, searchParams, db } = options;
  const spec = resource.table.csv_export;
  if (!spec) {
    return Response.json({ message: "Not found." }, { status: 404 });
  }

  const selectedIds = searchParams.getAll("ids[]");
  let recordsToExport: DemoStoredRecord[];

  if (selectedIds.length > 0) {
    if (selectedIds.length > 100) {
      return Response.json(
        { message: "Validation failed.", errors: { ids: ["Xuất theo lựa chọn tối đa 100 dòng."] } },
        { status: 422 },
      );
    }
    const rawTrashed = searchParams.get("trashed") ?? "without";
    const byKey = new Map(sourceRecords.map((r) => [r._key, r]));
    recordsToExport = [];
    for (const id of selectedIds) {
      const found = byKey.get(id);
      if (!found) {
        return Response.json({ message: "Not found." }, { status: 404 });
      }
      if (rawTrashed === "only" && !found._trashed) continue;
      if (rawTrashed === "without" && found._trashed) continue;
      recordsToExport.push(found);
    }
  } else {
    const filtered = filterAndSortRecords({
      table: resource.table,
      resource,
      sourceRecords,
      searchParams,
      db,
    });
    if (!filtered.ok) {
      return Response.json({ message: "Validation failed.", errors: filtered.errors }, { status: 422 });
    }
    recordsToExport = filtered.records.slice(0, spec.max_rows);
  }

  const unmaskedRequested = searchParams.get("unmasked") === "1";
  const allowUnmasked = Boolean(unmaskedRequested && spec.can_export_unmasked);
  const exportCols = resource.table.columns.filter((c) => c.type !== "image");

  const headerLine = exportCols.map((c) => escapeCsvCell(c.label)).join(",");
  const bodyLines = recordsToExport.map((rec) =>
    exportCols
      .map((col) => {
        const val = resolveRecordCellValue(rec, col.name, resource, db, {
          masked: !allowUnmasked && col.type === "text" && col.masked,
        });
        return escapeCsvCell(val);
      })
      .join(","),
  );

  const csvText = `\uFEFF${[headerLine, ...bodyLines].join("\r\n")}\r\n`;
  const filename = spec.filename ?? `${resource.slug}.csv`;
  return new Response(csvText, {
    status: 200,
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${filename.replace(/[^A-Za-z0-9._-]/g, "_")}"`,
      "Cache-Control": "no-store",
    },
  });
}

export function buildCsvTemplateResponse(resource: DemoResourceSpec): Response {
  const spec = resource.table.csv_import;
  if (!spec) {
    return Response.json({ message: "Not found." }, { status: 404 });
  }
  const headerLine = spec.columns.map((c) => escapeCsvCell(c.label)).join(",");
  const csvText = `\uFEFF${headerLine}\r\n`;
  return new Response(csvText, {
    status: 200,
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${resource.slug}-mau.csv"`,
      "Cache-Control": "no-store",
    },
  });
}

/** Minimal RFC 4180 CSV parser supporting quoted multiline fields and CRLF/LF newlines. */
export function parseCsvRows(rawText: string): string[][] {
  const text = rawText.startsWith("\uFEFF") ? rawText.slice(1) : rawText;
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i]!;
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          cell += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        cell += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
      row.push(cell);
      cell = "";
    } else if (ch === "\r" || ch === "\n") {
      if (ch === "\r" && text[i + 1] === "\n") i += 1;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
    } else {
      cell += ch;
    }
  }
  if (inQuotes || cell.length > 0 || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }
  return rows;
}

export async function handleCsvImport(options: {
  resource: DemoResourceSpec;
  body: unknown;
  db: DemoDatabaseView;
  stagedUploads: ReadonlySet<string>;
  commitRecords: (rows: Record<string, FieldValue>[]) => void;
}): Promise<Response> {
  const { resource, body, db, stagedUploads, commitRecords } = options;
  const spec = resource.table.csv_import;
  if (!spec) {
    return Response.json({ message: "Not found." }, { status: 404 });
  }
  if (!(body instanceof FormData)) {
    return Response.json(
      { message: "Validation failed.", errors: { file: ["Vui lòng chọn tệp CSV để nhập."] } },
      { status: 422 },
    );
  }
  const file = body.get("file");
  if (!(file instanceof Blob)) {
    return Response.json(
      { message: "Validation failed.", errors: { file: ["Không tìm thấy tệp CSV trong biểu mẫu."] } },
      { status: 422 },
    );
  }
  if (file.size === 0) {
    return Response.json(
      { message: "Validation failed.", errors: { file: ["Tệp CSV đang trống."] } },
      { status: 422 },
    );
  }
  if (file.size > spec.max_kb * 1024) {
    return Response.json({ message: "Payload too large." }, { status: 413 });
  }

  const bytes = new Uint8Array(await file.arrayBuffer());
  let text: string;
  try {
    text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return Response.json(
      { message: "Validation failed.", errors: { file: ["Tệp CSV phải sử dụng bảng mã UTF-8."] } },
      { status: 422 },
    );
  }

  const parsedRows = parseCsvRows(text);
  if (parsedRows.length === 0) {
    return Response.json(
      { message: "Validation failed.", errors: { file: ["Tệp CSV không có dòng tiêu đề."] } },
      { status: 422 },
    );
  }

  const header = parsedRows[0]!.map((h) => h.trim());
  const expectedLabels = spec.columns.map((c) => c.label.trim());
  const expectedNames = spec.columns.map((c) => c.name.trim());
  const matchesLabels =
    header.length === expectedLabels.length && header.every((h, idx) => h === expectedLabels[idx]);
  const matchesNames =
    header.length === expectedNames.length && header.every((h, idx) => h === expectedNames[idx]);

  if (!matchesLabels && !matchesNames) {
    return Response.json(
      {
        message: "Validation failed.",
        errors: { file: [`Dòng tiêu đề CSV phải khớp mẫu: ${expectedLabels.join(", ")}.`] },
      },
      { status: 422 },
    );
  }

  const dataRows = parsedRows.slice(1);
  const nonEmptyRows: Array<{ line: number; cells: string[] }> = [];
  dataRows.forEach((cells, idx) => {
    if (cells.every((c) => c.trim() === "")) return;
    nonEmptyRows.push({ line: idx + 2, cells });
  });

  if (nonEmptyRows.length === 0) {
    return Response.json(
      { message: "Validation failed.", errors: { file: ["Tệp CSV chưa có dòng dữ liệu nào."] } },
      { status: 422 },
    );
  }
  if (nonEmptyRows.length > spec.max_rows) {
    return Response.json(
      {
        message: "Validation failed.",
        errors: { file: [`Tệp CSV vượt quá tối đa ${spec.max_rows} dòng.`] },
      },
      { status: 422 },
    );
  }

  const formFields = collectFormFields(resource.form);
  const fieldByName = new Map(formFields.map((f) => [f.name, f]));
  const prepared: Record<string, FieldValue>[] = [];
  const rowErrors: CsvImportRowError[] = [];

  for (const { line, cells } of nonEmptyRows) {
    const rawInput: Record<string, unknown> = {};
    const lineErrors: Record<string, [string, ...string[]]> = {};

    spec.columns.forEach((col, colIdx) => {
      const cell = (cells[colIdx] ?? "").trim();
      if (cell === "") {
        if (col.required) {
          lineErrors[col.name] = [`Vui lòng nhập ${col.label.toLowerCase()}.`];
        }
        return;
      }
      const fieldSpec = fieldByName.get(col.name);
      if (fieldSpec?.type === "number" || fieldSpec?.type === "money") {
        const num = Number(cell);
        if (!Number.isFinite(num)) {
          lineErrors[col.name] = [`${col.label} phải là số hợp lệ.`];
          return;
        }
        rawInput[col.name] = num;
      } else if (fieldSpec?.type === "toggle") {
        rawInput[col.name] = cell === "true" || cell === "1" || cell.toLowerCase() === "có";
      } else {
        rawInput[col.name] = cell;
      }
    });

    if (Object.keys(lineErrors).length > 0) {
      rowErrors.push({ line, errors: lineErrors });
      continue;
    }

    const validated = validateAndNormalizeFormInput({
      fields: formFields,
      input: rawInput,
      mode: "create",
      resource,
      db,
      stagedUploads,
    });

    if (!validated.ok) {
      rowErrors.push({ line, errors: validated.errors });
    } else {
      prepared.push(validated.data);
    }
  }

  if (rowErrors.length > 0) {
    const limited = rowErrors.slice(0, 50) as [CsvImportRowError, ...CsvImportRowError[]];
    const failedBody: CsvImportFailed = {
      message: "Validation failed.",
      row_errors: limited,
      total_errors: rowErrors.length,
    };
    return Response.json(failedBody, { status: 422 });
  }

  commitRecords(prepared);
  const okBody: CsvImportResult = {
    imported: prepared.length,
    notification: {
      status: "success",
      title: `Đã nhập thành công ${prepared.length} ${resource.singularLabel}`,
    },
  };
  return Response.json(okBody, { status: 200 });
}
