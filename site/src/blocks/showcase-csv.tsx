"use client";
// Interactive showcases for `CsvExport` (`action-export-csv`) and `CsvImport` (`action-import-csv`)
// using `schema/v1/fixtures` data, `@tino/ui` primitives, and real renderer formatters.
import { Button, DataTable, Dialog, useToast } from "@tino/ui";
import { Download, FileSpreadsheet, Upload } from "lucide-react";
import { useMemo, useState } from "react";
import { formatNumber } from "../../../renderer/src/format";
import { en as rendererEn } from "../../../renderer/src/i18n/en";
import { vi as rendererVi } from "../../../renderer/src/i18n/vi";
import { tableColumns } from "../../../renderer/src/nodes/columns";
import type { Column, CsvImportColumn, CsvImportFailed, Row } from "../../../renderer/src/schema";
import importFailedFixture from "../../../schema/v1/fixtures/csv-import-failed.rows.json";
import productsCsvPageFixture from "../../../schema/v1/fixtures/page.shop-products-csv.json";
import orderRowsFixture from "../../../schema/v1/fixtures/rows.shop-orders.json";
import { useSiteEnv } from "../env";
import { ShowcaseFrame } from "./showcase-frame";

const ORDER_ROWS: Row[] = [
  ...(orderRowsFixture.data as Row[]),
  { _key: "3", _can: { view: true, update: true, delete: false }, code: "10480", "customer.name": "Hoàng Tú", status: "paid", total: 390000 },
];

const IMPORT_COLUMNS = productsCsvPageFixture.table.csv_import.columns as readonly CsvImportColumn[];

function ExportCsvShowcase() {
  const { lang } = useSiteEnv();
  const en = lang === "en";
  const text = en ? rendererEn : rendererVi;
  const toast = useToast();
  const cellCtx = useMemo(() => ({ locale: lang, timezone: "Asia/Ho_Chi_Minh", text }), [lang, text]);

  const [selected, setSelected] = useState<Set<string>>(() => new Set(["1"]));
  const [lastExport, setLastExport] = useState<{ filename: string; rows: number; mode: "all" | "selected" }>({
    filename: "don-hang.csv",
    rows: ORDER_ROWS.length,
    mode: "all",
  });

  const columns = useMemo(() => {
    const defs: Column[] = [
      { type: "text", name: "code", label: en ? "Order" : "Mã đơn", mono: true },
      { type: "text", name: "customer.name", label: en ? "Customer" : "Khách hàng" },
      {
        type: "badge",
        name: "status",
        label: en ? "Status" : "Trạng thái",
        options: [
          { value: "new", label: en ? "Pending" : "Chờ xử lý", color: "warning" },
          { value: "paid", label: en ? "Paid" : "Đã thanh toán", color: "success" },
          { value: "done", label: en ? "Completed" : "Hoàn tất", color: "success" },
        ],
      },
      { type: "money", name: "total", label: en ? "Total" : "Tổng tiền", currency: "VND" },
    ];
    return tableColumns(defs, cellCtx).columns;
  }, [en, cellCtx]);

  const triggerExport = (mode: "all" | "selected") => {
    const count = mode === "selected" ? selected.size : ORDER_ROWS.length;
    setLastExport({ filename: "don-hang.csv", rows: count, mode });
    toast({
      tone: "ok",
      title: en ? `Exported ${count} rows to don-hang.csv` : `Đã xuất ${count} dòng ra don-hang.csv`,
      text: en ? "UTF-8 BOM attached · Formula cells escaped." : "Đã gắn BOM UTF-8 · Đã thoát ký tự công thức.",
    });
  };

  return (
    <ShowcaseFrame
      valuePreview={lastExport}
      onReset={() => {
        setSelected(new Set(["1"]));
        setLastExport({ filename: "don-hang.csv", rows: ORDER_ROWS.length, mode: "all" });
      }}
    >
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="text-sm font-semibold text-ink">{en ? "Orders" : "Đơn hàng"}</div>
          <Button
            kind="secondary"
            size="sm"
            icon={<Download aria-hidden="true" className="size-4" strokeWidth={2} />}
            onClick={() => triggerExport("all")}
          >
            {en ? "Export CSV" : "Xuất CSV"}
          </Button>
        </div>
        <DataTable
          caption={en ? "Orders with CSV export" : "Danh sách đơn hàng có xuất CSV"}
          mode="client"
          mobile="cards"
          columns={columns}
          rows={ORDER_ROWS}
          rowKey={(r) => r._key}
          pageSizes={[10]}
          defaultState={{ pageSize: 10 }}
          selection={{
            selected,
            onChange: setSelected,
            bulkActions: (
              <Button
                kind="secondary"
                size="sm"
                icon={<Download aria-hidden="true" className="size-4" strokeWidth={2} />}
                onClick={() => triggerExport("selected")}
              >
                {en ? `Export ${selected.size} selected` : `Xuất ${selected.size} dòng đã chọn`}
              </Button>
            ),
          }}
          noun={en ? "orders" : "đơn hàng"}
        />
      </div>
    </ShowcaseFrame>
  );
}

function ImportCsvShowcase() {
  const { lang } = useSiteEnv();
  const en = lang === "en";
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [sample, setSample] = useState<"errors" | "valid">("errors");
  const [state, setState] = useState<"idle" | "errors" | "imported">("errors");

  const failedFixture = importFailedFixture as unknown as CsvImportFailed;
  const labelByName = useMemo(() => new Map(IMPORT_COLUMNS.map((c) => [c.name, c.label])), []);
  const rowErrors = useMemo(
    () =>
      failedFixture.row_errors.flatMap((row) =>
        Object.entries(row.errors).flatMap(([field, msgs]) =>
          msgs.map((msg, idx) => ({
            key: `${row.line}-${field}-${idx}`,
            line: row.line,
            label: labelByName.get(field) ?? field,
            msg,
          })),
        ),
      ),
    [failedFixture, labelByName],
  );

  const runImport = () => {
    if (sample === "valid") {
      setState("imported");
      setOpen(false);
      toast({ tone: "ok", title: en ? "Imported 3 products" : "Đã nhập 3 sản phẩm" });
      return;
    }
    setState("errors");
  };

  return (
    <ShowcaseFrame
      valuePreview={{
        sample,
        status: state,
        max_rows: productsCsvPageFixture.table.csv_import.max_rows,
        max_kb: productsCsvPageFixture.table.csv_import.max_kb,
      }}
      onReset={() => {
        setOpen(false);
        setSample("errors");
        setState("errors");
      }}
    >
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-card border border-line bg-panel p-4">
        <div className="space-y-0.5">
          <div className="text-sm font-semibold text-ink">{en ? "Products" : "Sản phẩm"}</div>
          <p className="text-xs text-ink-3">
            {en
              ? "Click Import CSV to inspect template columns and transactional per-row validation."
              : "Bấm Nhập CSV để thử tải tệp mẫu và xem bảng báo lỗi theo từng dòng."}
          </p>
        </div>
        <Button
          kind="secondary"
          icon={<Upload aria-hidden="true" className="size-[18px]" strokeWidth={2} />}
          onClick={() => setOpen(true)}
        >
          {en ? "Import CSV" : "Nhập CSV"}
        </Button>
      </div>

      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        closeOnBackdrop={false}
        className="max-w-[520px]"
        title={en ? "Import product CSV" : "Nhập CSV sản phẩm"}
        description={
          en
            ? "Download the template, fill up to 1,000 rows (max 2 MB, UTF-8) and upload."
            : "Tải tệp mẫu, điền tối đa 1.000 dòng (tối đa 2 MB, mã hoá UTF-8) rồi tải lên để nhập."
        }
        footer={
          <>
            <Button kind="secondary" onClick={() => setOpen(false)}>
              {en ? "Cancel" : "Huỷ"}
            </Button>
            <Button kind="primary" onClick={runImport}>
              {en ? "Import CSV" : "Nhập CSV"}
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-3.5">
          <div className="flex flex-col gap-2 rounded-[14px] border border-line bg-panel-2 p-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold text-ink-2">
                {en ? "Template columns" : "Cột trong tệp mẫu"}
              </span>
              <Button
                kind="ghost"
                size="sm"
                icon={<Download aria-hidden="true" className="size-4" strokeWidth={2} />}
                onClick={() =>
                  toast({
                    tone: "info",
                    title: en ? "Downloaded products-template.csv" : "Đã tải san-pham-mau.csv",
                  })
                }
              >
                {en ? "Download CSV template" : "Tải tệp mẫu CSV"}
              </Button>
            </div>
            <ul className="flex flex-wrap gap-1.5">
              {IMPORT_COLUMNS.map((col) => (
                <li
                  key={col.name}
                  className="inline-flex items-center gap-1 rounded-ctl border border-line bg-panel px-2.5 py-0.5 text-xs text-ink-2"
                >
                  <span className="font-medium text-ink">{col.label}</span>
                  {col.required && (
                    <span className="text-ink-3">({en ? "required" : "bắt buộc"})</span>
                  )}
                </li>
              ))}
            </ul>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 rounded-[14px] border border-dashed border-line-2 bg-panel-2 p-3.5">
            <div className="flex items-center gap-2.5">
              <span className="grid size-9 shrink-0 place-items-center rounded-tile bg-brand-100 text-brand-ink">
                <FileSpreadsheet aria-hidden="true" className="size-5" strokeWidth={2} />
              </span>
              <div>
                <p className="font-mono text-sm font-semibold text-ink">
                  {sample === "valid" ? "san-pham-hop-le.csv" : "san-pham-loi.csv"}
                </p>
                <p className="text-xs text-ink-3">
                  {sample === "valid"
                    ? en
                      ? "3 valid rows"
                      : "3 dòng hợp lệ"
                    : en
                      ? "2 invalid rows (rollback)"
                      : "2 dòng lỗi (quay lui toàn tệp)"}
                </p>
              </div>
            </div>
            <div className="flex gap-1.5">
              <Button
                kind={sample === "errors" ? "secondary" : "ghost"}
                size="sm"
                onClick={() => {
                  setSample("errors");
                  setState("errors");
                }}
              >
                {en ? "Sample errors" : "Mẫu có lỗi"}
              </Button>
              <Button
                kind={sample === "valid" ? "secondary" : "ghost"}
                size="sm"
                onClick={() => {
                  setSample("valid");
                  setState("idle");
                }}
              >
                {en ? "Valid sample" : "Mẫu hợp lệ"}
              </Button>
            </div>
          </div>

          {state === "errors" && (
            <div role="alert" className="overflow-hidden rounded-[14px] border border-line bg-bad-bg">
              <div className="border-b border-line px-3.5 py-2 text-sm font-semibold text-bad">
                {en
                  ? `${formatNumber(importFailedFixture.total_errors, lang)} invalid rows — nothing saved`
                  : `Có ${formatNumber(importFailedFixture.total_errors, lang)} dòng không hợp lệ — chưa lưu bản ghi nào`}
              </div>
              <ul className="max-h-44 divide-y divide-line overflow-y-auto bg-panel px-3.5">
                {rowErrors.map((item) => (
                  <li key={item.key} className="py-2 text-[13px] leading-relaxed text-ink-2">
                    <span className="font-semibold text-ink tabular-nums">
                      {en ? `Row ${item.line} · ${item.label}:` : `Dòng ${item.line} · ${item.label}:`}
                    </span>{" "}
                    <span className="text-bad">{item.msg}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      </Dialog>
    </ShowcaseFrame>
  );
}

export function CsvActionShowcase({ kind }: { kind: "action-export-csv" | "action-import-csv" }) {
  if (kind === "action-export-csv") return <ExportCsvShowcase />;
  return <ImportCsvShowcase />;
}
