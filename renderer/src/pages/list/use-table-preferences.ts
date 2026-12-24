// Per-user table customization state (`schema/v1` 1.15):
// - Reads localStorage synchronously as an instant cache (and fallback when `table.customizable.persisted` is off).
// - When `persisted` is true, loads from `GET /_table-preferences/{tableKey}` (so clearing localStorage still
//   restores the server-saved preference), saves changes optimistically with a 300 ms debounce via `PUT`, and
//   resets via `DELETE`.
// - If a Saved View temporarily supplies `overrideColumns`, those columns take precedence for display without
//   overwriting the user's personal preference.
// - `hide_below: "xl"` leaves a column out of a table narrower than 1280 px unless the user turned it on. That choice is
//   about the width of this screen, so it stays in this browser and is not part of the saved preference.
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { isApiError } from "../../api/errors";
import { queryKeys, useApi } from "../../api/queries";
import { retryAfterText, useText } from "../../i18n";
import { arrayMove } from "../../reorder/use-reorder-list";
import {
  isKnownColumn,
  type Column,
  type Me,
  type Table,
  type TableDensity,
  type TablePreferencePayload,
  type UnknownNode,
} from "../../schema";
import { isWideOnly } from "../../nodes/columns/columns-for-width";
import { useToast, type DataTableDensity } from "../../tino-ui";
import { useNarrowTables } from "../../use-wide-screen";

const SAVE_DEBOUNCE_MS = 300;

export function tablePreferenceStorageKey(panelId: string, userId: string, tableKey: string): string {
  return `tinoleaf:v1:table-pref:${panelId}:${userId}:${tableKey}`;
}

function readLocal(key: string): Partial<TablePreferencePayload> | null {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object") return null;
    return parsed as Partial<TablePreferencePayload>;
  } catch {
    return null;
  }
}

const turnedOnKey = (storageKey: string): string => `${storageKey}:xl`;

/** Columns the user turned on although the table is narrow. */
function readTurnedOn(storageKey: string): readonly string[] {
  try {
    const parsed: unknown = JSON.parse(window.localStorage.getItem(turnedOnKey(storageKey)) ?? "[]");
    return Array.isArray(parsed) ? parsed.filter((name) => typeof name === "string") : [];
  } catch {
    return [];
  }
}

function writeLocal(key: string, payload: TablePreferencePayload | readonly string[]): void {
  try {
    window.localStorage.setItem(key, JSON.stringify(payload));
  } catch {
    // Ignore storage quota or private-mode errors.
  }
}

function removeLocal(key: string): void {
  try {
    window.localStorage.removeItem(key);
  } catch {
    // Ignore storage errors.
  }
}

export function sanitizePreference(
  raw: Partial<TablePreferencePayload> | null | undefined,
  declaredNames: readonly string[],
  lockedSet: ReadonlySet<string>,
  defaults: TablePreferencePayload,
): TablePreferencePayload {
  if (!raw) return defaults;
  const declaredSet = new Set(declaredNames);

  const seenOrder = new Set<string>();
  const column_order: string[] = [];
  if (Array.isArray(raw.column_order)) {
    for (const item of raw.column_order) {
      if (typeof item === "string" && declaredSet.has(item) && !seenOrder.has(item)) {
        seenOrder.add(item);
        column_order.push(item);
      }
    }
  }
  for (const name of declaredNames) {
    if (!seenOrder.has(name)) {
      seenOrder.add(name);
      column_order.push(name);
    }
  }

  const seenHidden = new Set<string>();
  const hidden_columns: string[] = [];
  if (Array.isArray(raw.hidden_columns)) {
    for (const item of raw.hidden_columns) {
      if (typeof item === "string" && declaredSet.has(item) && !lockedSet.has(item) && !seenHidden.has(item)) {
        seenHidden.add(item);
        hidden_columns.push(item);
      }
    }
  }

  const density: TableDensity =
    raw.density === "compact" || raw.density === "default" ? raw.density : defaults.density;

  return { column_order, hidden_columns, density };
}

function samePayload(a: TablePreferencePayload, b: TablePreferencePayload): boolean {
  if (a.density !== b.density) return false;
  if (a.column_order.length !== b.column_order.length) return false;
  if (a.hidden_columns.length !== b.hidden_columns.length) return false;
  for (let i = 0; i < a.column_order.length; i++) {
    if (a.column_order[i] !== b.column_order[i]) return false;
  }
  for (let i = 0; i < a.hidden_columns.length; i++) {
    if (a.hidden_columns[i] !== b.hidden_columns[i]) return false;
  }
  return true;
}

export interface UseTablePreferencesOptions {
  panelId: string;
  tableKey: string;
  table: Table;
  /** Optional temporary column list from an active Saved View; overrides display without overwriting personal prefs. */
  overrideColumns?: readonly string[] | null;
}

export interface TablePreferencesController {
  enabled: boolean;
  persisted: boolean;
  density: DataTableDensity;
  orderedColumns: Column[];
  visibleSchemaColumns: Array<Column | UnknownNode>;
  /** `visibleSchemaColumns` without those that are left out at this width. */
  shownColumns: Array<Column | UnknownNode>;
  hiddenSet: ReadonlySet<string>;
  /** Columns that are off in the menu: hidden by the user, or left out at this width. */
  offSet: ReadonlySet<string>;
  lockedSet: ReadonlySet<string>;
  isCustomized: boolean;
  resetting: boolean;
  setDensity: (density: DataTableDensity) => void;
  toggleColumn: (name: string, visible: boolean) => void;
  reorderColumn: (fromIndex: number, toIndex: number) => void;
  reset: () => Promise<void>;
}

export function useTablePreferences({
  panelId,
  tableKey,
  table,
  overrideColumns,
}: UseTablePreferencesOptions): TablePreferencesController {
  const api = useApi();
  const queryClient = useQueryClient();
  const toast = useToast();
  const t = useText();

  const spec = table.customizable;
  const enabled = Boolean(spec);
  const persisted = Boolean(spec?.persisted);
  const userId = queryClient.getQueryData<Me>(queryKeys.me())?.id ?? "anon";
  const storageKey = tablePreferenceStorageKey(panelId, userId, tableKey);

  const knownColumns = useMemo(
    () => (table.columns as ReadonlyArray<Column | UnknownNode>).filter(isKnownColumn),
    [table.columns],
  );
  const unknownColumns = useMemo(
    () => (table.columns as ReadonlyArray<Column | UnknownNode>).filter((c) => !isKnownColumn(c)),
    [table.columns],
  );
  const declaredNames = useMemo(() => knownColumns.map((c) => c.name), [knownColumns]);
  const lockedSet = useMemo<ReadonlySet<string>>(() => {
    if (spec?.locked_columns && spec.locked_columns.length > 0) {
      return new Set(spec.locked_columns);
    }
    const primary = knownColumns.find((c) => c.type !== "image")?.name ?? knownColumns[0]?.name;
    return primary ? new Set([primary]) : new Set();
  }, [spec, knownColumns]);

  const defaults = useMemo<TablePreferencePayload>(() => {
    const declaredSet = new Set(declaredNames);
    const defaultHidden = (spec?.default_hidden_columns ?? []).filter(
      (name) => declaredSet.has(name) && !lockedSet.has(name),
    );
    return {
      column_order: [...declaredNames],
      hidden_columns: defaultHidden,
      density: spec?.default_density ?? "default",
    };
  }, [declaredNames, lockedSet, spec]);

  const [pref, setPref] = useState<TablePreferencePayload>(() =>
    enabled ? sanitizePreference(readLocal(storageKey), declaredNames, lockedSet, defaults) : defaults,
  );
  const [turnedOn, setTurnedOn] = useState<readonly string[]>(() => (enabled ? readTurnedOn(storageKey) : []));
  const [resetting, setResetting] = useState(false);
  const narrow = useNarrowTables();

  // Track whether the user edited locally since this tableKey mounted so an in-flight GET doesn't clobber edits.
  const dirtyRef = useRef(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastKeyRef = useRef(storageKey);

  useEffect(() => {
    if (lastKeyRef.current !== storageKey) {
      lastKeyRef.current = storageKey;
      dirtyRef.current = false;
      if (timerRef.current) {
        clearTimeout(timerRef.current);
        timerRef.current = null;
      }
      setPref(enabled ? sanitizePreference(readLocal(storageKey), declaredNames, lockedSet, defaults) : defaults);
      setTurnedOn(enabled ? readTurnedOn(storageKey) : []);
    }
  }, [storageKey, enabled, declaredNames, lockedSet, defaults]);

  useEffect(
    () => () => {
      if (timerRef.current) {
        clearTimeout(timerRef.current);
        timerRef.current = null;
      }
    },
    [],
  );

  const remote = useQuery({
    queryKey: queryKeys.tablePreferences(panelId, tableKey),
    queryFn: ({ signal }) => api.getTablePreferences(tableKey, signal),
    enabled: enabled && persisted,
    staleTime: 60_000,
  });

  useEffect(() => {
    if (!enabled || !persisted || !remote.data || dirtyRef.current) return;
    const sanitized = sanitizePreference(remote.data, declaredNames, lockedSet, defaults);
    setPref(sanitized);
    writeLocal(storageKey, sanitized);
  }, [enabled, persisted, remote.data, declaredNames, lockedSet, defaults, storageKey]);

  const notifyError = useCallback(
    (title: string, err: unknown) => {
      if (isApiError(err, "unauthenticated") || isApiError(err, "user-changed")) return;
      const text = isApiError(err, "session-refreshed")
        ? t.sessionRefreshed
        : isApiError(err, "throttled")
          ? retryAfterText(t, err.retryAfter)
          : isApiError(err, "network")
            ? t.networkErrorText
            : t.serverErrorText;
      toast({ tone: "bad", title, text, duration: 0 });
    },
    [t, toast],
  );

  const schedulePersist = useCallback(
    (next: TablePreferencePayload) => {
      writeLocal(storageKey, next);
      if (!persisted) return;
      if (timerRef.current) clearTimeout(timerRef.current);
      timerRef.current = setTimeout(() => {
        timerRef.current = null;
        void api
          .saveTablePreferences(tableKey, next)
          .then((saved) => {
            const sanitized = sanitizePreference(saved, declaredNames, lockedSet, defaults);
            queryClient.setQueryData(queryKeys.tablePreferences(panelId, tableKey), sanitized);
            writeLocal(storageKey, sanitized);
          })
          .catch((err) => {
            notifyError(t.tableSavePreferencesFailed, err);
          });
      }, SAVE_DEBOUNCE_MS);
    },
    [api, declaredNames, defaults, lockedSet, notifyError, panelId, persisted, queryClient, storageKey, t.tableSavePreferencesFailed, tableKey],
  );

  const setDensity = useCallback(
    (density: DataTableDensity) => {
      if (!enabled) return;
      dirtyRef.current = true;
      setPref((current) => {
        if (current.density === density) return current;
        const next: TablePreferencePayload = { ...current, density };
        schedulePersist(next);
        return next;
      });
    },
    [enabled, schedulePersist],
  );

  const toggleColumn = useCallback(
    (name: string, visible: boolean) => {
      if (!enabled || lockedSet.has(name)) return;
      const column = knownColumns.find((col) => col.name === name);
      if (column && isWideOnly(column)) {
        const next = turnedOn.filter((other) => other !== name);
        if (visible) next.push(name);
        setTurnedOn(next);
        writeLocal(turnedOnKey(storageKey), next);
        // Turned on: nothing else to change unless it was hidden. Turned off in a narrow table: it goes there only,
        // as before the user turned it on.
        const done = visible
          ? !pref.hidden_columns.includes(name)
          : narrow && !defaults.hidden_columns.includes(name);
        if (done) return;
      }
      dirtyRef.current = true;
      setPref((current) => {
        const hidden = new Set(current.hidden_columns);
        if (visible) hidden.delete(name);
        else hidden.add(name);
        const hidden_columns = declaredNames.filter((n) => hidden.has(n) && !lockedSet.has(n));
        const next: TablePreferencePayload = { ...current, hidden_columns };
        schedulePersist(next);
        return next;
      });
    },
    [declaredNames, defaults, enabled, knownColumns, lockedSet, narrow, pref.hidden_columns, schedulePersist, storageKey, turnedOn],
  );

  const reorderColumn = useCallback(
    (fromIndex: number, toIndex: number) => {
      if (!enabled || fromIndex === toIndex) return;
      dirtyRef.current = true;
      setPref((current) => {
        const nextOrder = arrayMove(current.column_order, fromIndex, toIndex);
        const next: TablePreferencePayload = { ...current, column_order: nextOrder };
        schedulePersist(next);
        return next;
      });
    },
    [enabled, schedulePersist],
  );

  const reset = useCallback(async () => {
    if (!enabled) return;
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    dirtyRef.current = true;
    setPref(defaults);
    setTurnedOn([]);
    removeLocal(storageKey);
    removeLocal(turnedOnKey(storageKey));
    if (!persisted) return;
    setResetting(true);
    try {
      await api.resetTablePreferences(tableKey);
      queryClient.setQueryData(queryKeys.tablePreferences(panelId, tableKey), defaults);
    } catch (err) {
      notifyError(t.tableResetPreferencesFailed, err);
    } finally {
      setResetting(false);
    }
  }, [api, defaults, enabled, notifyError, panelId, persisted, queryClient, storageKey, t.tableResetPreferencesFailed, tableKey]);

  const orderedColumns = useMemo(() => {
    const byName = new Map(knownColumns.map((col) => [col.name, col]));
    const out: Column[] = [];
    for (const name of pref.column_order) {
      const col = byName.get(name);
      if (col) out.push(col);
    }
    for (const col of knownColumns) {
      if (!out.includes(col)) out.push(col);
    }
    return out;
  }, [knownColumns, pref.column_order]);

  const hiddenSet = useMemo<ReadonlySet<string>>(() => new Set(pref.hidden_columns), [pref.hidden_columns]);

  const visibleSchemaColumns = useMemo<Array<Column | UnknownNode>>(() => {
    if (!enabled) return [...table.columns];
    if (overrideColumns && overrideColumns.length > 0) {
      const byName = new Map(knownColumns.map((col) => [col.name, col]));
      const selected: Array<Column | UnknownNode> = [];
      for (const name of overrideColumns) {
        const col = byName.get(name);
        if (col) selected.push(col);
      }
      return [...(selected.length > 0 ? selected : orderedColumns), ...unknownColumns];
    }
    const visible = orderedColumns.filter((col) => !hiddenSet.has(col.name));
    return [...(visible.length > 0 ? visible : orderedColumns.slice(0, 1)), ...unknownColumns];
  }, [enabled, hiddenSet, knownColumns, orderedColumns, overrideColumns, table.columns, unknownColumns]);

  // A column that starts hidden and is no longer hidden was turned on by the user, in this browser or another.
  const leftOut = useMemo<ReadonlySet<string>>(() => {
    if (!narrow) return new Set();
    const chosen = new Set([...turnedOn, ...defaults.hidden_columns]);
    return new Set(
      knownColumns
        .filter((col) => isWideOnly(col) && !(enabled && (lockedSet.has(col.name) || chosen.has(col.name))))
        .map((col) => col.name),
    );
  }, [defaults, enabled, knownColumns, lockedSet, narrow, turnedOn]);
  const shownColumns = useMemo(
    () => visibleSchemaColumns.filter((col) => !(isKnownColumn(col) && leftOut.has(col.name))),
    [leftOut, visibleSchemaColumns],
  );
  const offSet = useMemo<ReadonlySet<string>>(() => new Set([...hiddenSet, ...leftOut]), [hiddenSet, leftOut]);

  const isCustomized = useMemo(
    () => enabled && (turnedOn.length > 0 || !samePayload(pref, defaults)),
    [enabled, pref, defaults, turnedOn],
  );

  return {
    enabled,
    persisted,
    density: enabled ? pref.density : "default",
    orderedColumns,
    visibleSchemaColumns,
    shownColumns,
    hiddenSet,
    offSet,
    lockedSet,
    isCustomized,
    resetting,
    setDensity,
    toggleColumn,
    reorderColumn,
    reset,
  };
}
