// "Forgot password?" page at {path}/forgot-password (Boot.password_reset): one email box. _forgot-password answers
// the same 200 whatever the email (http-contract.md §4), so the page always shows the same "if it exists" banner;
// 422 shows the server's text under the box, 429 the wait.
import { useId, useState, type FormEvent } from "react";
import { BackLink, Banner, Button, TextInput } from "../tino-ui";
import { isApiError } from "../api/errors";
import { useApi } from "../api/queries";
import { retryAfterText, useText, type Text } from "../i18n";
import { normalizeBase } from "../router";
import { AuthPageLayout, type AuthPageProps } from "./auth-page-layout";

interface ForgotError {
  field: string | null;
  form: string | null;
}

function forgotError(t: Text, error: unknown): ForgotError {
  if (isApiError(error, "validation")) {
    const field = error.fieldErrors.email?.[0] ?? null;
    return { field, form: field ? null : t.serverErrorText };
  }
  if (isApiError(error, "throttled")) return { field: null, form: `${t.throttledTitle}. ${retryAfterText(t, error.retryAfter)}` };
  if (isApiError(error, "session-refreshed")) return { field: null, form: t.sessionRefreshed };
  if (isApiError(error, "network")) return { field: null, form: t.networkErrorText };
  return { field: null, form: t.serverErrorText };
}

export function ForgotPasswordPage({ boot, ...frame }: AuthPageProps) {
  const t = useText();
  const api = useApi();
  const id = useId();
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<ForgotError>({ field: null, form: null });
  const [busy, setBusy] = useState(false);
  const base = normalizeBase(boot.panel.path);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setSent(false);
    setError({ field: null, form: null });
    try {
      await api.forgotPassword({ email });
      setSent(true);
    } catch (err) {
      setError(forgotError(t, err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthPageLayout boot={boot} {...frame}>
      <h1 className="text-[26px] leading-tight font-bold tracking-[-0.03em]">{t.forgotTitle}</h1>
      <p className="mt-1.5 text-sm text-ink-3">{t.forgotSub}</p>
      <form className="mt-6 flex flex-col gap-4" onSubmit={submit} noValidate>
        {sent && <Banner tone="ok" role="status" title={t.resetSentBanner} />}
        {error.form && <Banner tone="bad" role="alert" title={error.form} />}
        <div className="flex flex-col gap-1.5">
          <label className="text-sm font-semibold" htmlFor={`${id}-email`}>
            {t.loginEmail}
          </label>
          <TextInput
            id={`${id}-email`}
            type="email"
            autoComplete="username"
            autoFocus
            required
            invalid={Boolean(error.field)}
            aria-invalid={error.field ? true : undefined}
            aria-describedby={error.field ? `${id}-email-error` : undefined}
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
          {error.field && (
            <p id={`${id}-email-error`} className="text-[13px] leading-normal text-bad">
              {error.field}
            </p>
          )}
        </div>
        <Button type="submit" size="lg" className="mt-1 w-full" disabled={busy}>
          {t.sendResetLink}
        </Button>
      </form>
      <BackLink href={`${base}/login`} className="mt-5">
        {t.loginBack}
      </BackLink>
    </AuthPageLayout>
  );
}
