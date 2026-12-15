// Delete with confirmation (design-system ConfirmDialog: focus stays inside, Esc and Huỷ close without calling
// the server, focus returns to the button that opened it). One record → DELETE `_records/{resource}/{key}`;
// several → bulk delete. On success: notification, lists of the resource refreshed, then `onDeleted`.
import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { ConfirmDialog } from "../tino-ui";
import { queryKeys, useApi } from "../api/queries";
import { formatNumber } from "../format";
import { useText } from "../i18n";
import { useNotify, useNotifyError } from "../notify/notify";
import type { ActionResult, Locale } from "../schema";
import { runBulkDelete } from "./run-bulk-delete";

export type DeleteTarget = { kind: "one"; key: string; name: string } | { kind: "many"; keys: string[] };

export interface ConfirmDeleteProps {
  resource: string;
  singular: string;
  locale: Locale;
  /** When true, the resource soft-deletes into the trash rather than removing permanently. */
  softDeletes?: boolean;
  /** What to delete; null keeps the dialog closed. */
  target: DeleteTarget | null;
  onClose: () => void;
  /** After a successful delete; bulk delete passes the server's result (for its `redirect`). */
  onDeleted?: (result?: ActionResult) => void;
}

export function ConfirmDelete({ resource, singular, locale, softDeletes = false, target, onClose, onDeleted }: ConfirmDeleteProps) {
  const t = useText();
  const api = useApi();
  const queryClient = useQueryClient();
  const notify = useNotify();
  const notifyError = useNotifyError();
  const [busy, setBusy] = useState(false);

  const confirm = async () => {
    if (!target || busy) return;
    setBusy(true);
    try {
      let result: ActionResult | undefined;
      if (target.kind === "one") {
        await api.remove(resource, target.key);
        notify({ status: "success", title: softDeletes ? t.softDeleted(singular) : t.deleted(singular) });
      } else {
        result = await runBulkDelete(api, resource, target.keys);
        notify(result.notification);
      }
      await queryClient.invalidateQueries({ queryKey: queryKeys.rowsOf(resource) });
      onDeleted?.(result);
    } catch (err) {
      notifyError(err);
    } finally {
      setBusy(false);
      onClose();
    }
  };

  const many = target?.kind === "many";
  return (
    <ConfirmDialog
      open={target !== null}
      onClose={onClose}
      tone="danger"
      busy={busy}
      title={
        many ? t.bulkDeleteTitle(formatNumber(target.keys.length, locale), singular) : t.deleteTitle(singular)
      }
      description={
        target?.kind === "one"
          ? softDeletes
            ? t.softDeleteText(target.name)
            : t.deleteText(target.name)
          : softDeletes
            ? t.bulkSoftDeleteText
            : t.bulkDeleteText
      }
      confirmLabel={softDeletes ? t.softDeleteConfirm : t.delete}
      cancelLabel={t.formCancel}
      onConfirm={() => void confirm()}
    />
  );
}
