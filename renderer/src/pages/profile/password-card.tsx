// "Change password" card of the profile page (design system pattern "bao-mat"): current password across the row,
// new password and its repeat side by side from 768 px. The server keeps the session (new id) and signs out the
// user's other sessions.
import { useState, type FormEvent } from "react";
import { Banner, Button, Card, FormGrid, useToast } from "../../tino-ui";
import { useApi } from "../../api/queries";
import { useText } from "../../i18n";
import { PasswordInput } from "./password-input";
import { NO_ERROR, profileError } from "./profile-errors";

export function PasswordCard({ minLength }: { minLength: number }) {
  const t = useText();
  const api = useApi();
  const toast = useToast();
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [repeat, setRepeat] = useState("");
  const [error, setError] = useState(NO_ERROR);
  const [busy, setBusy] = useState(false);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError(NO_ERROR);
    try {
      await api.changePassword({ current_password: current, password: next, password_confirmation: repeat });
      setCurrent("");
      setNext("");
      setRepeat("");
      toast({ tone: "ok", title: t.passwordChanged });
    } catch (err) {
      setError(profileError(t, err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card title={t.passwordTitle} sub={t.passwordSub}>
      <form onSubmit={submit} className="flex h-full flex-col" noValidate>
        <FormGrid className="flex-1 content-start">
          {error.form && (
            <FormGrid.Full>
              <Banner tone="bad" role="alert" title={error.form} />
            </FormGrid.Full>
          )}
          <FormGrid.Full>
            <PasswordInput
              label={t.currentPassword}
              value={current}
              onChange={setCurrent}
              autoComplete="current-password"
              error={error.fields.current_password}
            />
          </FormGrid.Full>
          <PasswordInput
            label={t.newPassword}
            value={next}
            onChange={setNext}
            autoComplete="new-password"
            hint={t.newPasswordHint(minLength)}
            error={error.fields.password}
          />
          <PasswordInput
            label={t.confirmPassword}
            value={repeat}
            onChange={setRepeat}
            autoComplete="new-password"
            error={error.fields.password_confirmation}
          />
          <FormGrid.Actions className="mt-auto">
            <Button type="submit" disabled={busy}>
              {t.passwordSubmit}
            </Button>
          </FormGrid.Actions>
        </FormGrid>
      </form>
    </Card>
  );
}
