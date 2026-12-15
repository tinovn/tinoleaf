// CSV import modal dialog (Dialog closeOnBackdrop={false}):
// - Lists accepted template columns and provides a template download link.
// - Lets the user pick or drop a .csv file, checks max_kb, and uploads FormData via api.importCsv.
// - Shows whole-file errors (413 / 422 ValidationError) in a Banner and per-row errors (422 CsvImportFailed)
//   in a compact scrollable box (`Dòng 4 · SKU: Đã có`), with "Còn N lỗi khác" when total_errors exceeds shown rows.
// - On 200 CsvImportResult, closes, fires Toast via notification, and invalidates table rows and schemas.
import { useQueryClient } from "@tanstack/react-query";
import { Download, FileSpreadsheet, Upload } from "lucide-react";
import { useEffect, useId, useMemo, useRef, useState, type DragEvent, type MouseEvent } from "react";
import { Banner, Button, Dialog, cx, FOCUS_RING } from "../tino-ui";
import { isApiError } from "../api/errors";
import { queryKeys, useApi } from "../api/queries";
import { formatNumber } from "../format";
import { retryAfterText, useLocale, useText } from "../i18n";
import { useNotify } from "../notify/notify";
import { loginHref } from "../router";
import type { CsvImportResult, CsvImportRowError, CsvImportSpec, Locale } from "../schema";
import { triggerBlobDownload } from "./export-csv";

export interface ImportCsvDialogProps {
  open: boolean;
  onClose: () => void;
  resource: string;
  singular: string;
  panelPath: string;
  spec: CsvImportSpec;
  onImported?: (result: CsvImportResult) => void;
}

interface RowErrorState {
  rows: readonly CsvImportRowError[];
  total: number;
}

interface BannerErrorState {
  title: string;
  text?: string;
  unauthenticated?: boolean;
}

/** Formats a kilobyte cap or file size with locale separators (e.g. 2.048 KB -> "2 MB", 512 -> "512 KB"). */
export function formatCsvSizeKb(kb: number, locale: Locale): string {
  if (kb >= 1024 && kb % 1024 === 0) {
    return `${formatNumber(kb / 1024, locale)} MB`;
  }
  return `${formatNumber(kb, locale)} KB`;
}

function formatFileBytes(bytes: number, locale: Locale): string {
  if (bytes < 1024) return `${formatNumber(bytes, locale)} B`;
  const kb = Math.ceil(bytes / 1024);
  if (kb >= 1024) {
    return `${formatNumber(bytes / (1024 * 1024), locale, 1)} MB`;
  }
  return `${formatNumber(kb, locale)} KB`;
}

export function ImportCsvDialog(props: ImportCsvDialogProps) {
  if (!props.open) return null;
  return <ImportCsvDialogInner {...props} />;
}

function ImportCsvDialogInner({
  onClose,
  resource,
  singular,
  panelPath,
  spec,
  onImported,
}: ImportCsvDialogProps) {
  const t = useText();
  const locale = useLocale();
  const api = useApi();
  const notify = useNotify();
  const queryClient = useQueryClient();
  const fileId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const inFlight = useRef(false);

  const [file, setFile] = useState<File | null>(null);
  const [dragging, setDragging] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [downloadingTemplate, setDownloadingTemplate] = useState(false);
  const [banner, setBanner] = useState<BannerErrorState | null>(null);
  const [rowErrorState, setRowErrorState] = useState<RowErrorState | null>(null);

  useEffect(() => {
    if (!file) return;
    return api.holdPage();
  }, [api, file]);

  const maxSizeText = useMemo(() => formatCsvSizeKb(spec.max_kb, locale), [spec.max_kb, locale]);
  const columnLabels = useMemo(() => {
    const map = new Map<string, string>();
    for (const col of spec.columns) map.set(col.name, col.label);
    return map;
  }, [spec.columns]);

  const handleClose = () => {
    if (submitting) return;
    onClose();
  };

  const selectFile = (next: File | null) => {
    setFile(next);
    setBanner(null);
    setRowErrorState(null);
    if (next && next.size > spec.max_kb * 1024) {
      setBanner({ title: t.csvImportFailed, text: t.csvFileTooLarge(maxSizeText) });
    }
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragging(false);
    if (submitting) return;
    const dropped = e.dataTransfer.files?.[0] ?? null;
    if (dropped) selectFile(dropped);
  };

  const handleDownloadTemplate = async (e: MouseEvent<HTMLAnchorElement>) => {
    e.preventDefault();
    if (downloadingTemplate) return;
    setDownloadingTemplate(true);
    setBanner(null);
    try {
      const result = await api.importTemplate(resource);
      triggerBlobDownload(result.blob, result.filename ?? `${resource}-template.csv`);
    } catch (err) {
      if (isApiError(err, "unauthenticated") || isApiError(err, "user-changed")) return;
      const text = isApiError(err, "forbidden")
        ? t.csvImportForbidden
        : isApiError(err, "not-found")
          ? t.notFoundText
          : isApiError(err, "network")
            ? t.networkErrorText
            : t.serverErrorText;
      setBanner({ title: t.csvTemplateFailed, text });
    } finally {
      setDownloadingTemplate(false);
    }
  };

  const handleSubmit = async () => {
    if (!file || inFlight.current) return;
    if (file.size > spec.max_kb * 1024) {
      setBanner({ title: t.csvImportFailed, text: t.csvFileTooLarge(maxSizeText) });
      return;
    }
    inFlight.current = true;
    setSubmitting(true);
    setBanner(null);
    setRowErrorState(null);
    try {
      const result = await api.importCsv(resource, file);
      onClose();
      notify(result.notification);
      void queryClient.invalidateQueries({ queryKey: queryKeys.rowsOf(resource) });
      void queryClient.invalidateQueries({ queryKey: queryKeys.schemas() });
      onImported?.(result);
    } catch (err) {
      if (isApiError(err, "user-changed")) {
        // Session guard reloads the page.
      } else if (isApiError(err, "unauthenticated")) {
        setBanner({ title: t.sessionEnded, text: t.actionSessionEndedText, unauthenticated: true });
      } else if (isApiError(err, "forbidden")) {
        setBanner({ title: t.csvImportForbidden });
      } else if (isApiError(err, "session-refreshed")) {
        setBanner({ title: t.sessionRefreshed });
      } else if (isApiError(err, "payload-too-large")) {
        setBanner({ title: t.csvImportFailed, text: t.csvFileTooLarge(maxSizeText) });
      } else if (isApiError(err, "throttled")) {
        setBanner({ title: t.csvImportFailed, text: retryAfterText(t, err.retryAfter) });
      } else if (isApiError(err, "validation")) {
        if (err.rowErrors.length > 0) {
          setRowErrorState({
            rows: err.rowErrors,
            total: err.totalErrors ?? err.rowErrors.length,
          });
        } else {
          const messages = err.fieldErrors.file ?? Object.values(err.fieldErrors).flat();
          setBanner({
            title: t.csvImportFailed,
            text: messages.filter(Boolean).join(" ") || t.actionInvalid,
          });
        }
      } else if (isApiError(err, "not-found")) {
        setBanner({ title: t.csvImportFailed, text: t.notFoundText });
      } else if (isApiError(err, "network")) {
        setBanner({ title: t.csvImportFailed, text: t.networkErrorText });
      } else {
        setBanner({ title: t.csvImportFailed, text: t.serverErrorText });
      }
    } finally {
      inFlight.current = false;
      setSubmitting(false);
    }
  };

  const flattenedRowErrors = useMemo(() => {
    if (!rowErrorState) return [];
    const items: Array<{ key: string; line: number; fieldLabel: string; message: string }> = [];
    for (const row of rowErrorState.rows) {
      for (const [field, messages] of Object.entries(row.errors)) {
        // `_row`: the row fails as a whole (its record would leave what the user may see), not on one column.
        const fieldLabel = columnLabels.get(field) ?? (field === "_row" ? t.csvImportWholeRow : field);
        messages.forEach((message, idx) => {
          items.push({
            key: `${row.line}-${field}-${idx}`,
            line: row.line,
            fieldLabel,
            message,
          });
        });
      }
    }
    return items;
  }, [columnLabels, rowErrorState, t]);

  const remainingErrors = rowErrorState ? Math.max(0, rowErrorState.total - rowErrorState.rows.length) : 0;

  return (
    <Dialog
      open
      onClose={handleClose}
      closeOnBackdrop={false}
      className="max-w-[520px]"
      title={t.csvImportTitle(singular)}
      description={t.csvImportDescription(formatNumber(spec.max_rows, locale), maxSizeText)}
      footer={
        <>
          <Button kind="secondary" disabled={submitting} onClick={handleClose}>
            {t.formCancel}
          </Button>
          <Button
            kind="primary"
            disabled={!file || submitting || file.size > spec.max_kb * 1024}
            onClick={() => void handleSubmit()}
          >
            {submitting ? t.csvImporting : t.csvImportSubmit}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <div className="flex flex-col gap-2.5 rounded-[14px] border border-line bg-panel-2 p-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-semibold text-ink-2">{t.csvTemplateColumnsLabel}</span>
            <a
              href={api.importTemplateUrl(resource)}
              download={`${resource}-template.csv`}
              onClick={(e) => void handleDownloadTemplate(e)}
              aria-disabled={downloadingTemplate || undefined}
              className={cx(
                "inline-flex items-center gap-1.5 rounded-ctl text-sm font-semibold text-brand-ink underline-offset-2 hover:underline",
                FOCUS_RING,
              )}
            >
              <Download aria-hidden="true" className="size-4 shrink-0" strokeWidth={2} />
              <span>{t.csvDownloadTemplate}</span>
            </a>
          </div>
          <ul className="flex flex-wrap gap-1.5" aria-label={t.csvTemplateColumnsLabel}>
            {spec.columns.map((col) => (
              <li
                key={col.name}
                className="inline-flex items-center gap-1 rounded-ctl border border-line bg-panel px-2.5 py-0.5 text-xs text-ink-2"
              >
                <span className="font-medium text-ink">{col.label}</span>
                {col.required && <span className="text-ink-3">({t.csvColumnRequired})</span>}
              </li>
            ))}
          </ul>
        </div>

        <div
          onDragOver={(e) => {
            e.preventDefault();
            if (!submitting) setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={handleDrop}
          className={cx(
            "relative rounded-[14px] border border-dashed transition-colors focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-focus",
            dragging ? "border-brand bg-brand-50" : "border-line-2 bg-panel-2 hover:border-ink-4",
            submitting && "opacity-70",
          )}
        >
          <input
            ref={inputRef}
            id={fileId}
            type="file"
            accept=".csv,text/csv"
            disabled={submitting}
            aria-label={t.csvChooseFile}
            className="sr-only"
            onChange={(e) => {
              const next = e.target.files?.[0] ?? null;
              e.target.value = "";
              if (next) selectFile(next);
            }}
          />
          {file ? (
            <div className="flex w-full items-center justify-between gap-3 p-4 text-left">
              <div className="flex min-w-0 items-center gap-2.5">
                <span className="grid size-9 shrink-0 place-items-center rounded-tile bg-brand-100 text-brand-ink">
                  <FileSpreadsheet aria-hidden="true" className="size-5" strokeWidth={2} />
                </span>
                <div className="min-w-0">
                  <p className="truncate font-mono text-sm font-semibold text-ink">{file.name}</p>
                  <p className="text-xs text-ink-3 tabular-nums">{formatFileBytes(file.size, locale)}</p>
                </div>
              </div>
              <Button
                kind="ghost"
                size="sm"
                disabled={submitting}
                onClick={() => inputRef.current?.click()}
              >
                {t.csvChangeFile}
              </Button>
            </div>
          ) : (
            <label
              htmlFor={fileId}
              className={cx(
                "flex flex-col items-center justify-center gap-2 p-5 text-center",
                submitting ? "cursor-not-allowed" : "cursor-pointer",
              )}
            >
              <span className="grid size-10 place-items-center rounded-tile bg-panel text-ink-3 shadow-ctl">
                <Upload aria-hidden="true" className="size-5" strokeWidth={2} />
              </span>
              <span className="text-sm font-semibold text-ink">{t.csvChooseFile}</span>
              <span className="text-xs text-ink-3">{t.csvFileHint}</span>
            </label>
          )}
        </div>

        {banner && (
          <Banner
            tone="bad"
            role="alert"
            title={banner.title}
            text={banner.text}
            action={
              banner.unauthenticated ? (
                <a
                  href={loginHref(panelPath)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-sm font-semibold text-brand-ink underline underline-offset-2"
                >
                  {t.sessionEndedSignIn}
                </a>
              ) : undefined
            }
          />
        )}

        {rowErrorState && flattenedRowErrors.length > 0 && (
          <div role="alert" className="overflow-hidden rounded-[14px] border border-line bg-bad-bg">
            <div className="border-b border-line px-3.5 py-2.5 text-sm font-semibold text-bad">
              {t.csvImportRowErrorsTitle(formatNumber(rowErrorState.total, locale))}
            </div>
            <ul className="max-h-52 divide-y divide-line overflow-y-auto bg-panel px-3.5">
              {flattenedRowErrors.map((item) => (
                <li key={item.key} className="py-2 text-[13px] leading-relaxed text-ink-2">
                  <span className="font-semibold text-ink tabular-nums">
                    {t.csvImportRowLine(formatNumber(item.line, locale), item.fieldLabel)}
                  </span>{" "}
                  <span className="text-bad">{item.message}</span>
                </li>
              ))}
            </ul>
            {remainingErrors > 0 && (
              <div className="border-t border-line bg-panel-2 px-3.5 py-2 text-xs font-medium text-ink-3 tabular-nums">
                {t.csvImportMoreErrors(formatNumber(remainingErrors, locale))}
              </div>
            )}
          </div>
        )}
      </div>
    </Dialog>
  );
}
