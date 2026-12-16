// Shared TanStack Query hook and request builder for server-computed `Select` and `MultiSelect` options
// (`options_from_server`). Calls `POST {path}/_options/{resource}/{field_path}` on first open, on debounced
// search (250 ms), whenever a `depends_on` sibling changes, or on mount when a saved edit value needs its label.
import { useQuery } from "@tanstack/react-query";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { queryKeys, useApi } from "../../api/queries";
import type { Choice, FieldValue, OptionsRequest } from "../../schema";
import type { FieldContext } from "./field-props";

export const DEPENDENT_DEBOUNCE_MS = 250;

export function resolveDependentFieldPath(fieldName: string, ctx: FieldContext): string {
  return ctx.optionsPathPrefix ? `${ctx.optionsPathPrefix}.${fieldName}` : fieldName;
}

export function buildOptionsRequest(ctx: FieldContext, query: string): OptionsRequest {
  const body: OptionsRequest = {
    form: ctx.formValues ? { ...ctx.formValues } : {},
  };
  if (ctx.recordKey !== undefined) body.record = ctx.recordKey;
  if (ctx.actionName !== undefined) body.action = ctx.actionName;
  if (ctx.repeaterItem !== undefined && ctx.repeaterItemIndex !== undefined) {
    body.item = { ...ctx.repeaterItem };
    body.item_index =
      ctx.repeaterItemIndex.length === 2
        ? [ctx.repeaterItemIndex[0], ctx.repeaterItemIndex[1]]
        : [ctx.repeaterItemIndex[0]];
  }
  const trimmed = query.trim();
  if (trimmed !== "") {
    body.q = [...trimmed].slice(0, 100).join("");
  }
  return body;
}

export function readDependencyValues(
  dependsOn: readonly string[] | undefined,
  scopeValues: Readonly<Record<string, FieldValue | undefined>> | undefined,
): unknown[] {
  if (!dependsOn || dependsOn.length === 0) return [];
  return dependsOn.map((name) => scopeValues?.[name] ?? null);
}

export interface UseDependentOptionsArgs {
  fieldName: string;
  dependsOn?: readonly string[];
  ctx: FieldContext;
  /** True when the current saved value has no known label yet and should fetch once to resolve it. */
  hasUnresolvedValue: boolean;
  /** Fallback called after a `depends_on` change when a standalone harness has not cleared the value yet. */
  onDependenciesChanged: () => void;
}

export interface DependentOptionsState {
  options: readonly Choice[];
  loading: boolean;
  error: boolean;
  resetRevision: number;
  setOpen: (next: boolean) => void;
  setSearch: (next: string) => void;
}

export function useDependentOptions({
  fieldName,
  dependsOn,
  ctx,
  hasUnresolvedValue,
  onDependenciesChanged,
}: UseDependentOptionsArgs): DependentOptionsState {
  const api = useApi();
  const [open, setOpenState] = useState(false);
  const [search, setSearch] = useState("");
  const [depFetchKey, setDepFetchKey] = useState<string | null>(null);
  const [resetRevision, setResetRevision] = useState(0);

  const fieldPath = resolveDependentFieldPath(fieldName, ctx);
  const depValues = useMemo(
    () => readDependencyValues(dependsOn, ctx.scopeValues),
    [dependsOn, ctx.scopeValues],
  );
  const depsSignature = useMemo(() => JSON.stringify(depValues), [depValues]);

  const [prevDeps, setPrevDeps] = useState(depsSignature);
  if (prevDeps !== depsSignature) {
    setPrevDeps(depsSignature);
    setSearch("");
    setDepFetchKey(depsSignature);
    setResetRevision((n) => n + 1);
  }

  const onDepsChangedRef = useRef(onDependenciesChanged);
  useEffect(() => {
    onDepsChangedRef.current = onDependenciesChanged;
  }, [onDependenciesChanged]);

  useEffect(() => {
    if (resetRevision === 0) return;
    onDepsChangedRef.current();
  }, [resetRevision]);

  const setOpen = useCallback((next: boolean) => {
    setOpenState(next);
    if (!next) {
      setDepFetchKey(null);
    }
  }, []);

  const trimmed = search.trim();
  const request = buildOptionsRequest(ctx, trimmed);
  const enabled = open || depFetchKey === depsSignature || hasUnresolvedValue;

  const query = useQuery({
    queryKey: queryKeys.dependentOptions(ctx.resource, fieldPath, {
      record: ctx.recordKey,
      action: ctx.actionName,
      itemIndex: ctx.repeaterItemIndex,
      depValues,
      q: trimmed,
    }),
    queryFn: ({ signal }) => api.dependentOptions(ctx.resource, fieldPath, request, signal),
    enabled,
    staleTime: 0,
  });

  return {
    options: query.isError ? [] : (query.data?.data ?? []),
    loading: query.isFetching,
    error: query.isError,
    resetRevision,
    setOpen,
    setSearch,
  };
}
