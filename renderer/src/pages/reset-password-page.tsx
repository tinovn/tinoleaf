// Reset page at {path}/reset-password?token=…&email=… (Boot.password_reset), opened from the email. The token and
// email are read once, then the query is dropped from the address bar and history (history.replaceState), so the
// token neither stays in history nor goes out as a Referer. The new password goes to _reset-password, which never
// signs in: on success the page opens the login page with a toast. Every bad link is one 422 on `token`, shown with
// a way to ask for a new link (http-contract.md §4).
import { useEffect, useState, type FormEvent } from "react";
import { BackLink, Banner, Button, useToast } from "../tino-ui";
import { useApi } from "../api/queries";
import { useText } from "../i18n";
import { normalizeBase, type Router } from "../router";
import { AuthPageLayout, type AuthPageProps } from "./auth-page-layout";
import { PasswordInput } from "./profile/password-input";
import { NO_ERROR, profileError } from "./profile/profile-errors";

export interface ResetPasswordPageProps extends AuthPageProps {
  router: Router;
}

function linkOf(router: Router): { token: string; email: string } {
  const params = new URL(router.current(), "http://tinoleaf.invalid").searchParams;
  return { token: params.get("token") ?? "", email: params.get("email") ?? "" };
}

export function ResetPasswordPage({ boot, router, ...frame }: ResetPasswordPageProps) {
  const t = useText();
  const api = useApi();
  const toast = useToast();
  const base = normalizeBase(boot.panel.path);
  const [link] = useState(() => linkOf(router));
  const [password, setPassword] = useState("");
  const [repeat, setRepeat] = useState("");
  const [error, setError] = useState(NO_ERROR);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (router.current() !== `${base}/reset-password`) router.navigate(`${base}/reset-password`, { replace: true });
  }, [router, base]);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError(NO_ERROR);
    try {
      await api.resetPassword({ ...link, password, password_confirmation: repeat });
      toast({ tone: "ok", title: t.resetDone });
      router.navigate(`${base}/login`, { replace: true });
    } catch (err) {
      setError(profileError(t, err));
      setBusy(false);
    }
  };

  const complete = link.token !== "" && link.email !== "";
  const newLink = (
    <Button kind="secondary" size="sm" href={`${base}/forgot-password`}>
      {t.requestNewLink}
    </Button>
  );

  return (
    <AuthPageLayout boot={boot} {...frame}>
      <h1 className="text-[26px] leading-tight font-bold tracking-[-0.03em]">{t.resetTitle}</h1>
      {link.email && <p className="mt-1.5 text-sm break-words text-ink-3">{t.resetSub(link.email)}</p>}
      {!complete ? (
        <div className="mt-6">
          <Banner tone="bad" role="alert" title={t.resetLinkMissing} action={newLink} />
        </div>
      ) : (
        <form className="mt-6 flex flex-col gap-4" onSubmit={submit} noValidate>
          {error.fields.token && <Banner tone="bad" role="alert" title={error.fields.token} action={newLink} />}
          {error.form && <Banner tone="bad" role="alert" title={error.form} />}
          {/* For password managers: the account the new password belongs to. */}
          <input type="text" name="username" autoComplete="username" value={link.email} readOnly hidden />
          <PasswordInput
            label={t.newPassword}
            value={password}
            onChange={setPassword}
            autoComplete="new-password"
            autoFocus
            error={error.fields.password}
          />
          <PasswordInput
            label={t.confirmPassword}
            value={repeat}
            onChange={setRepeat}
            autoComplete="new-password"
            error={error.fields.password_confirmation}
          />
          <Button type="submit" size="lg" className="mt-1 w-full" disabled={busy}>
            {t.resetSubmit}
          </Button>
        </form>
      )}
      <BackLink href={`${base}/login`} className="mt-5">
        {t.loginBack}
      </BackLink>
    </AuthPageLayout>
  );
}
