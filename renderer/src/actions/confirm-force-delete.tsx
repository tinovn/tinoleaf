// Permanent delete with confirmation (tino-ui ConfirmDialog):
// - Single record uses `kind="type-name"` so the user must type the record's exact name before confirming.
// - Bulk permanent delete uses `kind="confirm"` (`tone="danger"`, never one-tap).
// Calls POST `_action/{resource}/force_delete` (`{ key }`) or `bulk_force_delete` (`{ ids }`).
import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { ConfirmDialog, useToast } from "../tino-ui";
import { isApiError } from "../api/errors";
import { queryKeys, useApi } from "../api/queries";
import { formatNumber } from "../format";
import { useText } from "../i18n";
import { useNotify, useNotifyError } from "../notify/notify";
import type { ActionResult, Locale } from "../schema";
import { BULK_MAX } from "./run-bulk-delete";

export type ForceDeleteTarget =
  | { kind: "one"; key: string; name: string }
  | { kind: "many"; keys: string[] };

export interface ConfirmForceDeleteProps {
  resource: string;
  singular: string;
  locale: Locale;
  /** What to permanently delete; null keeps the dialog closed. */
  target: ForceDeleteTarget | null;
  onClose: () => void;
  /** Called after a successful permanent delete with the server's ActionResult. */
  onDeleted?: (result: ActionResult) => void;
}

export function ConfirmForceDelete({
  resource,
  singular,
  locale,
  target,
  onClose,
  onDeleted,
}: ConfirmForceDeleteProps) {
  const t = useText();
  const api = useApi();
  const queryClient = useQueryClient();
  const notify = useNotify();
  const notifyError = useNotifyError();
  const toast = useToast();
  const [busy, setBusy] = useState(false);

  const confirm = async () => {
    if (!target || busy) return;
    setBusy(true);
    try {
      let result: ActionResult;
      if (target.kind === "one") {
        result = await api.runAction(resource, "force_delete", { key: target.key });
      } else {
        if (target.keys.length < 1 || target.keys.length > BULK_MAX) {
          throw new RangeError(`bulk force delete takes 1 to ${BULK_MAX} keys, got ${target.keys.length}`);
        }
        result = await api.runAction(resource, "bulk_force_delete", {
          ids: [...target.keys] as [string, ...string[]],
        });
      }
      notify(result.notification);
      await queryClient.invalidateQueries({ queryKey: queryKeys.rowsOf(resource) });
      void queryClient.invalidateQueries({ queryKey: queryKeys.schemas() });
      onDeleted?.(result);
    } catch (err) {
      if (isApiError(err, "forbidden")) {
        toast({ tone: "bad", title: t.deleteFailed, text: t.forceDeleteForbidden, duration: 0 });
      } else {
        notifyError(err);
      }
    } finally {
      setBusy(false);
      onClose();
    }
  };

  if (target?.kind === "one") {
    return (
      <ConfirmDialog
        open
        onClose={onClose}
        kind="type-name"
        name={target.name}
        tone="danger"
        closeOnBackdrop={false}
        busy={busy}
        title={t.forceDeleteTitle(singular)}
        description={t.forceDeleteText(target.name)}
        confirmLabel={t.forceDelete}
        cancelLabel={t.formCancel}
        onConfirm={() => void confirm()}
      />
    );
  }

  return (
    <ConfirmDialog
      open={target !== null}
      onClose={onClose}
      kind="confirm"
      tone="danger"
      closeOnBackdrop={false}
      busy={busy}
      title={target ? t.bulkForceDeleteTitle(formatNumber(target.keys.length, locale), singular) : ""}
      description={t.bulkForceDeleteText}
      confirmLabel={t.forceDelete}
      cancelLabel={t.formCancel}
      onConfirm={() => void confirm()}
    />
  );
}
