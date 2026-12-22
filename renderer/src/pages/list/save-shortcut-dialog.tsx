// Modal dialog for creating or renaming a personal or team-shared shortcut (`POST`/`PATCH /_views/{resource}`).
// Uses tino-ui Dialog (`closeOnBackdrop={false}`), TextInput, and FieldRow + Switch; completely omits the team-share
// toggle when `canShare === false`.
import { useId, useRef, useState, type FormEvent } from "react";
import { Banner, Button, Dialog, FieldRow, Switch, TextInput } from "../../tino-ui";
import { isApiError } from "../../api/errors";
import { useApi } from "../../api/queries";
import { retryAfterText, useText, type Text } from "../../i18n";
import { loginHref } from "../../router";
import type { SavedViewItem, SavedViewState } from "../../schema";

export type SaveShortcutDialogTarget =
  | { mode: "create" }
  | { mode: "rename"; item: SavedViewItem };

export interface SaveShortcutDialogProps {
  panelPath: string;
  resource: string;
  canShare: boolean;
  target: SaveShortcutDialogTarget | null;
  buildState: () => SavedViewState;
  onClose: () => void;
  onSaved: (item: SavedViewItem, mode: "create" | "rename") => void;
}

function saveBannerText(err: unknown, t: Text): { title: string; text?: string } {
  if (isApiError(err, "forbidden")) return { title: t.shortcutsForbidden };
  if (isApiError(err, "session-refreshed")) return { title: t.sessionRefreshed };
  if (isApiError(err, "unauthenticated")) return { title: t.sessionEnded, text: t.actionSessionEndedText };
  if (isApiError(err, "not-found")) return { title: t.notFoundText };
  if (isApiError(err, "throttled")) return { title: t.shortcutsSaveFailed, text: retryAfterText(t, err.retryAfter) };
  if (isApiError(err, "network")) return { title: t.networkErrorText };
  return { title: t.shortcutsSaveFailed, text: t.serverErrorText };
}

export function SaveShortcutDialog(props: SaveShortcutDialogProps) {
  if (!props.target) return null;
  return <SaveShortcutDialogBody {...props} target={props.target} />;
}

function SaveShortcutDialogBody({
  panelPath,
  resource,
  canShare,
  target,
  buildState,
  onClose,
  onSaved,
}: Omit<SaveShortcutDialogProps, "target"> & { target: SaveShortcutDialogTarget }) {
  const t = useText();
  const api = useApi();
  const baseId = useId();
  const formId = `${baseId}-shortcut-form`;
  const nameId = `${baseId}-shortcut-name`;
  const errorId = `${baseId}-shortcut-name-error`;

  const [name, setName] = useState(target.mode === "rename" ? target.item.name : "");
  const [isShared, setIsShared] = useState(target.mode === "rename" ? target.item.is_shared : false);
  const [fieldError, setFieldError] = useState<string | undefined>(undefined);
  const [submitError, setSubmitError] = useState<unknown>(null);
  const [submitting, setSubmitting] = useState(false);
  const inFlight = useRef(false);

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    e.stopPropagation();
    if (inFlight.current) return;
    const trimmed = name.trim();
    const charLen = [...trimmed].length;
    if (charLen < 1 || charLen > 60) {
      setFieldError(t.shortcutsNameRequired);
      document.getElementById(nameId)?.focus();
      return;
    }

    inFlight.current = true;
    setSubmitting(true);
    setFieldError(undefined);
    setSubmitError(null);
    try {
      const saved =
        target.mode === "create"
          ? await api.createSavedView(resource, {
              name: trimmed,
              is_shared: canShare ? isShared : false,
              state: buildState(),
            })
          : await api.updateSavedView(resource, target.item.id, {
              name: trimmed,
              ...(canShare ? { is_shared: isShared } : {}),
            });
      onSaved(saved, target.mode);
    } catch (err) {
      if (isApiError(err, "validation")) {
        const nameMsg = err.fieldErrors?.name?.[0];
        const firstMsg = Object.values(err.fieldErrors ?? {}).flat().find(Boolean);
        setFieldError(nameMsg ?? firstMsg ?? t.shortcutsSaveFailed);
        document.getElementById(nameId)?.focus();
      } else {
        setSubmitError(err);
      }
    } finally {
      inFlight.current = false;
      setSubmitting(false);
    }
  };

  const banner = submitError ? saveBannerText(submitError, t) : null;
  const dialogTitle = target.mode === "create" ? t.shortcutsSave : t.shortcutsRename;

  return (
    <Dialog
      open
      onClose={() => {
        if (!submitting) onClose();
      }}
      closeOnBackdrop={false}
      title={dialogTitle}
      footer={
        <>
          <Button kind="secondary" disabled={submitting} onClick={onClose}>
            {t.formCancel}
          </Button>
          <Button kind="primary" type="submit" form={formId} disabled={submitting}>
            {t.formSave}
          </Button>
        </>
      }
    >
      <form id={formId} noValidate onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
        {banner && (
          <Banner
            tone="bad"
            role="alert"
            title={banner.title}
            text={banner.text}
            action={
              isApiError(submitError, "unauthenticated") ? (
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
        <div className="flex min-w-0 flex-col gap-1.5">
          <label htmlFor={nameId} className="block text-sm font-semibold text-ink">
            {t.shortcutsNameField}
          </label>
          <TextInput
            id={nameId}
            value={name}
            maxLength={60}
            placeholder={t.shortcutsNamePlaceholder}
            disabled={submitting}
            invalid={Boolean(fieldError)}
            aria-describedby={fieldError ? errorId : undefined}
            onChange={(e) => {
              setName(e.target.value);
              if (fieldError) setFieldError(undefined);
            }}
          />
          {fieldError && (
            <p id={errorId} role="alert" className="text-[12.5px] font-medium text-bad">
              {fieldError}
            </p>
          )}
        </div>
        {canShare && (
          <FieldRow
            label={t.shortcutsShareWithTeam}
            hint={t.shortcutsSharedHint}
            className="border-t-0! py-1!"
          >
            {({ id, describedBy }) => (
              <Switch
                id={id}
                checked={isShared}
                onChange={setIsShared}
                disabled={submitting}
                aria-describedby={describedBy}
              />
            )}
          </FieldRow>
        )}
      </form>
    </Dialog>
  );
}
