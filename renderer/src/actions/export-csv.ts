// CSV export helper and hook for ListPage: downloads filtered rows or selected row IDs as a Blob in the same tab
// (never opening a blank tab), forwarding active search, filters, sort, trashed state, or selected ids[], and
// reporting 403/429/network/server failures as localized toasts.
import { useCallback, useEffect, useRef, useState } from "react";
import { useToast } from "../tino-ui";
import type { ExportCsvParams } from "../api/client";
import { isApiError } from "../api/errors";
import { useApi } from "../api/queries";
import { retryAfterText, useText } from "../i18n";
import { resolvedDefaultTab, serializeFilterQuery, type ListState } from "../pages/list/use-list-params";
import type { CsvExportSpec, Table } from "../schema";
import { BULK_MAX } from "./run-bulk-delete";

/** Builds query parameters for GET `_export/{resource}` from the active list state or selected row keys. */
export function buildExportCsvParams(
  state: ListState,
  selectedKeys?: readonly string[],
  table?: Table,
  unmasked?: boolean,
): ExportCsvParams {
  if (selectedKeys && selectedKeys.length > 0) {
    if (selectedKeys.length > BULK_MAX) {
      throw new RangeError(`CSV selected export takes 1 to ${BULK_MAX} keys, got ${selectedKeys.length}`);
    }
    const params: ExportCsvParams = { ids: [...selectedKeys] };
    if (state.trashed === "with" || state.trashed === "only") {
      params.trashed = state.trashed;
    }
    if (unmasked) {
      params.unmasked = true;
    }
    return params;
  }
  const params: ExportCsvParams = {};
  const q = state.q.trim();
  if (q) params.q = q;
  if (Object.keys(state.filters).length > 0) params.filter = state.filters;
  if (state.sort) {
    params.sort = state.sort.key;
    params.dir = state.sort.dir;
  }
  if (state.trashed === "with" || state.trashed === "only") {
    params.trashed = state.trashed;
  }
  const rules = serializeFilterQuery(state.rules);
  if (rules) {
    params.rules = rules;
  }
  if (state.tab && (!table || state.tab !== resolvedDefaultTab(table))) {
    params.tab = state.tab;
  }
  if (unmasked) {
    params.unmasked = true;
  }
  return params;
}

/** Triggers a same-tab browser download from a Blob without opening a new tab. */
export function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.className = "hidden";
  document.body.appendChild(anchor);
  try {
    anchor.click();
  } finally {
    anchor.remove();
    window.setTimeout(() => {
      URL.revokeObjectURL(url);
    }, 1000);
  }
}

function isAbortError(err: unknown): boolean {
  return err instanceof DOMException && err.name === "AbortError";
}

export function useCsvExport(resource: string, spec: CsvExportSpec | undefined, table?: Table) {
  const api = useApi();
  const toast = useToast();
  const t = useText();
  const [busy, setBusy] = useState<"all" | "selected" | null>(null);
  const inFlight = useRef(false);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  const exportRows = useCallback(
    async (state: ListState, selectedKeys?: readonly string[], unmasked?: boolean) => {
      if (!spec || inFlight.current) return;
      const mode = selectedKeys && selectedKeys.length > 0 ? "selected" : "all";
      inFlight.current = true;
      setBusy(mode);
      const controller = new AbortController();
      abortRef.current = controller;
      try {
        const params = buildExportCsvParams(state, selectedKeys, table, unmasked);
        const result = await api.exportCsv(resource, params, controller.signal);
        const filename = result.filename ?? spec.filename ?? `${resource}.csv`;
        triggerBlobDownload(result.blob, filename);
      } catch (err) {
        if (controller.signal.aborted || isAbortError(err)) return;
        if (isApiError(err, "unauthenticated") || isApiError(err, "user-changed")) return;
        let text = t.serverErrorText;
        if (isApiError(err, "forbidden")) {
          text = t.csvExportForbidden;
        } else if (isApiError(err, "throttled")) {
          text = retryAfterText(t, err.retryAfter);
        } else if (isApiError(err, "not-found")) {
          text = t.notFoundText;
        } else if (isApiError(err, "validation")) {
          const first = Object.values(err.fieldErrors).flat().find(Boolean);
          text = first ?? t.csvExportInvalid;
        } else if (isApiError(err, "network")) {
          text = t.networkErrorText;
        } else if (isApiError(err, "server") && err.detail) {
          text = err.detail;
        }
        toast({ tone: "bad", title: t.csvExportFailed, text, duration: 0 });
      } finally {
        if (abortRef.current === controller) abortRef.current = null;
        inFlight.current = false;
        setBusy(null);
      }
    },
    [api, resource, spec, t, table, toast],
  );

  return { busy, exportRows };
}
