// Client-side CSV builder and download helper for ChartWidget (`csv_download: true`):
// emits UTF-8 BOM, RFC 4180 CRLF quoting, and formula-injection neutralization matching
// the server CSV exporters (`http/csv.rs`, `http_csv.go`, `CsvFormulaGuard.php`).
import { triggerBlobDownload } from "../../actions/export-csv";
import { formatPercent } from "../../format";
import type { ChartWidgetData, Locale } from "../../schema";

const FORMULA_PREFIX = /^[=+\-@\t\r]/;
const PLAIN_NUMBER = /^-?[0-9]+(?:\.[0-9]+)?$/;

/**
 * Neutralizes a CSV cell that a spreadsheet could interpret as a formula by prepending `'`.
 * Matches the server CSV guard: cells starting (after ASCII spaces) with `=`, `+`, `-`, `@`,
 * `\t`, or `\r` are prefixed unless they are plain numbers such as `-12.5`.
 */
export function defuseCsvCell(cell: string): string {
  const start = cell.replace(/^ +/, "");
  if (start.length > 0 && FORMULA_PREFIX.test(start) && !PLAIN_NUMBER.test(start)) {
    return `'${cell}`;
  }
  return cell;
}

/** Encodes one RFC 4180 CSV line ending in CRLF, quoting cells containing `,`, `"`, `\n`, or `\r`. */
export function encodeCsvRecord(cells: readonly string[]): string {
  const encoded = cells.map((cell) => {
    if (cell.includes(",") || cell.includes('"') || cell.includes("\n") || cell.includes("\r")) {
      return `"${cell.replaceAll('"', '""')}"`;
    }
    return cell;
  });
  return `${encoded.join(",")}\r\n`;
}

/**
 * Allocates 1000 tenths of a percent (100.0%) using Hamilton's largest-remainder method,
 * matching `DonutChart`'s percentage display so table view and CSV sum to exactly 100.0%.
 */
export function allocateShareTenths(values: readonly number[]): number[] {
  const safe = values.map((v) => (Number.isFinite(v) && v > 0 ? v : 0));
  const total = safe.reduce((sum, v) => sum + v, 0);
  if (total <= 0) return safe.map(() => 0);

  const exact = safe.map((v) => (v / total) * 1000);
  const floors = exact.map((e) => Math.floor(e));
  const remaining = 1000 - floors.reduce((sum, f) => sum + f, 0);

  const order = exact
    .map((e, index) => ({
      index,
      remainder: e - (floors[index] ?? 0),
      tinyPositive: (safe[index] ?? 0) > 0 && (floors[index] ?? 0) === 0,
    }))
    .sort((a, b) => {
      if (b.remainder !== a.remainder) return b.remainder - a.remainder;
      if (a.tinyPositive !== b.tinyPositive) return a.tinyPositive ? -1 : 1;
      return a.index - b.index;
    });

  for (let k = 0; k < remaining; k++) {
    const slot = order[k];
    if (slot) floors[slot.index] = (floors[slot.index] ?? 0) + 1;
  }
  return floors;
}

/** Formats tenths of a percent (e.g. `640` -> `"64,0%"` in vi, `"64.0%"` in en). */
export function formatShareTenths(tenths: number, locale: Locale): string {
  return formatPercent(tenths / 10, locale, 1);
}

export interface BuildChartCsvOptions {
  data: ChartWidgetData;
  isDonut: boolean;
  categoryLabel: string;
  shareLabel: string;
  locale: Locale;
}

/** Builds a UTF-8 BOM RFC 4180 CSV string from a loaded `ChartWidgetData` payload. */
export function buildChartCsv({
  data,
  isDonut,
  categoryLabel,
  shareLabel,
  locale,
}: BuildChartCsvOptions): string {
  const headers = [categoryLabel, ...data.series.map((s) => s.name)];
  if (isDonut) headers.push(shareLabel);

  const shareTenths = isDonut ? allocateShareTenths(data.series[0]?.values ?? []) : [];

  const lines: string[] = [encodeCsvRecord(headers.map(defuseCsvCell))];
  for (let i = 0; i < data.labels.length; i++) {
    const cells = [
      defuseCsvCell(data.labels[i] ?? ""),
      ...data.series.map((s) => defuseCsvCell(String(s.values[i] ?? 0))),
    ];
    if (isDonut) {
      cells.push(defuseCsvCell(formatShareTenths(shareTenths[i] ?? 0, locale)));
    }
    lines.push(encodeCsvRecord(cells));
  }

  return `\uFEFF${lines.join("")}`;
}

/** Triggers a same-tab browser CSV download using the shared Blob download helper. */
export function downloadChartCsv(filename: string, csv: string): void {
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
  triggerBlobDownload(blob, filename);
}
