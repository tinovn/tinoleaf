// Dialog that asks for the current password again before a request that weakens or resets the account
// (http-contract.md §4, `_profile/*`). The server checks it and counts wrong tries; its message shows under the field.
import { useState, type FormEvent } from "react";
import { Banner, Button, Dialog, type ButtonKind } from "../../tino-ui";
import { useText } from "../../i18n";
import { PasswordInput } from "./password-input";
import { NO_ERROR, profileError } from "./profile-errors";

export interface CurrentPasswordDialogProps {
  open: boolean;
  title: string;
  text: string;
  submitLabel: string;
  kind?: ButtonKind;
  /** Sends the password; a rejection is shown in the dialog, which stays open. */
  onSubmit: (password: string) => Promise<void>;
  onClose: () => void;
}

export function CurrentPasswordDialog({ open, title, text, submitLabel, kind = "primary", onSubmit, onClose }: CurrentPasswordDialogProps) {
  const t = useText();
  const [password, setPassword] = useState("");
  const [error, setError] = useState(NO_ERROR);
  const [busy, setBusy] = useState(false);

  const close = () => {
    setPassword("");
    setError(NO_ERROR);
    onClose();
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError(NO_ERROR);
    try {
      await onSubmit(password);
      setPassword("");
    } catch (err) {
      setError(profileError(t, err));
    } finally {
      setBusy(false);
    }
  };

  const formId = "tinoleaf-current-password";
  return (
    <Dialog
      open={open}
      onClose={close}
      title={title}
      description={text}
      closeOnBackdrop={false}
      footer={
        <>
          <Button kind="secondary" onClick={close} disabled={busy}>
            {t.formCancel}
          </Button>
          <Button kind={kind} type="submit" form={formId} disabled={busy}>
            {submitLabel}
          </Button>
        </>
      }
    >
      <form id={formId} onSubmit={submit} className="flex flex-col gap-3" noValidate>
        {error.form && <Banner tone="bad" role="alert" title={error.form} />}
        <PasswordInput
          label={t.currentPassword}
          value={password}
          onChange={setPassword}
          autoComplete="current-password"
          error={error.fields.current_password}
          autoFocus
        />
      </form>
    </Dialog>
  );
}
