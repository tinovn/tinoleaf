// Saving one cell through `PATCH {path}/_records/{resource}/{key}/_cell`, shared by the popover (InlineEditPopover)
// and the switch (InlineToggle).
import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { isApiError } from "../../api/errors";
import { queryKeys, useApi } from "../../api/queries";
import { retryAfterText, type Text } from "../../i18n";
import type { Row, Scalar } from "../../schema";

/** Why the server did not take the value, in the panel's language. */
export function cellErrorText(err: unknown, column: string, t: Text): string {
  if (isApiError(err, "validation")) {
    return (
      err.fieldErrors[column]?.[0] ??
      err.fieldErrors.column?.[0] ??
      Object.values(err.fieldErrors)[0]?.[0] ??
      t.formInvalid
    );
  }
  if (isApiError(err, "session-refreshed")) return t.sessionRefreshed;
  if (isApiError(err, "forbidden")) return t.inlineEditForbidden;
  if (isApiError(err, "throttled")) return retryAfterText(t, err.retryAfter);
  if (isApiError(err, "network")) return t.networkErrorText;
  return t.inlineEditFailed;
}

/** Saves a cell of `row` and reloads the rows. After a conflict, `acceptVersion` makes the next save go through. */
export function useCellSave(resourceSlug: string, row: Row, column: string) {
  const api = useApi();
  const queryClient = useQueryClient();
  const [conflictOverride, setConflictOverride] = useState<{
    baseVersion: string | undefined;
    token: string;
  } | null>(null);
  const expectedVersion =
    conflictOverride && conflictOverride.baseVersion === row._version ? conflictOverride.token : row._version;

  const refresh = () => {
    setConflictOverride(null);
    void queryClient.invalidateQueries({ queryKey: queryKeys.rowsOf(resourceSlug) });
  };

  const save = async (value: Scalar) => {
    await api.updateCell(resourceSlug, row._key, {
      column,
      value,
      ...(expectedVersion ? { expected_version: expectedVersion } : {}),
    });
    setConflictOverride(null);
    await queryClient.invalidateQueries({ queryKey: queryKeys.rowsOf(resourceSlug) });
    void queryClient.invalidateQueries({ queryKey: queryKeys.schemas() });
  };

  return {
    save,
    refresh,
    acceptVersion: (token: string) => setConflictOverride({ baseVersion: row._version, token }),
  };
}
