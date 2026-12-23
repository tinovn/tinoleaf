// Sign-in page, drawn from Boot only (no _schema). _login answers 204, then _me records the user
// (http-contract.md §4). 422: the server sends one shared error for every cause; its field text is shown as is.
// When the account has two-step sign-in, _login answers 200 {two_factor_required: true} and the page asks for the
// code (design system docs/dung-trong-app.md §6): the 6-digit code of the app, or one recovery code, sent to
// _login/2fa. The steps indicator shows only then, never before the server said there is a code step. 429 on the
// code drops the waiting sign-in on the server, so the page goes back to the password.
// _login/2fa may answer the same 200 when one more code is needed: the typed code is cleared and asked for again.
// With Boot.external_sign_in the app checks sign-ins itself: no "Remember me" (the server ignores it), and the text of
// a refusal shows under the email box or the code box instead of in the banner.
// With Boot.password_reset, "Forgot password?" next to "Remember me" opens {path}/forgot-password.
import { useQueryClient } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import { useId, useState, type FormEvent } from "react";
import { Banner, Button, Checkbox, cx, FOCUS_RING, LoginSteps, OtpInput, TextInput, useTinoLink } from "../tino-ui";
import { isApiError } from "../api/errors";
import { queryKeys, useApi } from "../api/queries";
import { retryAfterText, useText, type Text } from "../i18n";
import { normalizeBase, pageHref, safeNext, type Router } from "../router";
import { AuthPageLayout, type AuthPageProps } from "./auth-page-layout";

function loginError(t: Text, error: unknown): string {
  if (isApiError(error, "validation")) return Object.values(error.fieldErrors).flat()[0] ?? t.loginFailed;
  if (isApiError(error, "throttled")) return `${t.throttledTitle}. ${retryAfterText(t, error.retryAfter)}`;
  if (isApiError(error, "session-refreshed")) return t.sessionRefreshed;
  if (isApiError(error, "network")) return t.networkErrorText;
  return t.serverErrorText;
}

export interface LoginPageProps extends AuthPageProps {
  router: Router;
  next: string | null;
}

type Step = "password" | "app" | "recovery";

export function LoginPage({ boot, router, next, ...frame }: LoginPageProps) {
  const t = useText();
  const { Link } = useTinoLink();
  const api = useApi();
  const queryClient = useQueryClient();
  const id = useId();
  // A public demo lists its shared accounts in Boot: cards under the form sign in with one click.
  const demos = boot.demo_logins ?? [];
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [remember, setRemember] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // The server's text under the email box or the code box; only with Boot.external_sign_in.
  const [fieldError, setFieldError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // The demo card whose sign-in is running, to show its busy state.
  const [demoBusy, setDemoBusy] = useState<string | null>(null);
  const [step, setStep] = useState<Step>("password");
  const [code, setCode] = useState("");
  const [codeInvalid, setCodeInvalid] = useState(false);
  // How many more codes the server asked for after the first one.
  const [codeRound, setCodeRound] = useState(0);
  const base = boot.panel.path;
  const external = boot.external_sign_in === true;

  const showError = (err: unknown, field: "email" | "code") => {
    const refused = external && isApiError(err, "validation") ? err.fieldErrors[field]?.[0] : undefined;
    if (refused) setFieldError(refused);
    else setError(loginError(t, err));
  };

  const signedIn = async () => {
    // Nothing cached from before the sign-in may be shown to this session.
    queryClient.clear();
    await queryClient.fetchQuery({ queryKey: queryKeys.me(), queryFn: () => api.me() });
    router.navigate(safeNext(next, base) ?? pageHref(base, ""), { replace: true });
  };

  const backToPassword = (message: string | null) => {
    setStep("password");
    setCode("");
    setCodeInvalid(false);
    setCodeRound(0);
    setFieldError(null);
    setError(message);
  };

  const signIn = async (credentials: { email: string; password: string }) => {
    setBusy(true);
    setError(null);
    setFieldError(null);
    try {
      const challenge = await api.login({ ...credentials, ...(remember ? { remember: true } : {}) });
      if (challenge?.two_factor_required) {
        setStep("app");
        setCode("");
        setCodeRound(0);
        return;
      }
      await signedIn();
    } catch (err) {
      showError(err, "email");
    } finally {
      setBusy(false);
      setDemoBusy(null);
    }
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    void signIn({ email, password });
  };

  // One click on a demo card: the form shows the account (kept on an error), then it signs in.
  const signInAsDemo = (demo: { email: string; password: string }) => {
    if (busy) return;
    setEmail(demo.email);
    setPassword(demo.password);
    setDemoBusy(demo.email);
    void signIn({ email: demo.email, password: demo.password });
  };

  const sendCode = async (value: string) => {
    if (busy) return;
    const typed = value.trim();
    setFieldError(null);
    if (step === "app" ? typed.length !== 6 : typed === "") {
      setError(t.loginCodeMissing);
      setCodeInvalid(true);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const challenge = await api.loginTwoFactor(typed);
      if (challenge?.two_factor_required) {
        setStep("app");
        setCode("");
        setCodeInvalid(false);
        setCodeRound((round) => round + 1);
        return;
      }
      await signedIn();
    } catch (err) {
      if (isApiError(err, "throttled")) {
        backToPassword(loginError(t, err));
        return;
      }
      showError(err, "code");
      setCodeInvalid(true);
      setCode("");
    } finally {
      setBusy(false);
    }
  };

  const switchCodeKind = () => {
    setStep(step === "app" ? "recovery" : "app");
    setCode("");
    setCodeInvalid(false);
    setFieldError(null);
    setError(null);
  };

  const fieldErrorText = fieldError && (
    <p id={`${id}-field-error`} role="alert" className="text-[13px] leading-normal text-bad">
      {fieldError}
    </p>
  );

  return (
    <AuthPageLayout boot={boot} {...frame}>
      {step !== "password" ? (
        <>
          <LoginSteps steps={[t.loginStepPassword, t.loginStepCode]} current={1} />
          <h1 className="text-[26px] leading-tight font-bold tracking-[-0.03em]">
            {step === "app" ? t.loginCodeTitle : t.loginRecoveryTitle}
          </h1>
          <p className="mt-1.5 text-sm text-ink-3">{step === "app" ? t.loginCodeSub : t.loginRecoverySub}</p>
          <form
            className="mt-6 flex flex-col gap-4"
            onSubmit={(event) => {
              event.preventDefault();
              void sendCode(code);
            }}
            noValidate
          >
            {error && <Banner tone="bad" role="alert" title={error} />}
            {!error && !fieldError && codeRound > 0 && <Banner tone="info" role="status" title={t.loginCodeAgain} />}
            {step === "app" ? (
              <OtpInput
                // Mounted again for each code the server asks for, so the first box has the focus.
                key={codeRound}
                autoFocus
                value={code}
                invalid={codeInvalid}
                disabled={busy}
                label={t.loginCodeLabel}
                onChange={(next) => {
                  setCodeInvalid(false);
                  setCode(next);
                }}
                onComplete={(completed) => {
                  void sendCode(completed);
                }}
              />
            ) : (
              <div className="flex flex-col gap-1.5">
                <label className="text-sm font-semibold" htmlFor={`${id}-recovery`}>
                  {t.loginRecoveryLabel}
                </label>
                <TextInput
                  id={`${id}-recovery`}
                  autoFocus
                  autoComplete="one-time-code"
                  autoCapitalize="characters"
                  spellCheck={false}
                  maxLength={24}
                  aria-invalid={codeInvalid || undefined}
                  aria-describedby={fieldError ? `${id}-field-error` : undefined}
                  value={code}
                  onChange={(e) => {
                    setCodeInvalid(false);
                    setCode(e.target.value);
                  }}
                />
              </div>
            )}
            {fieldErrorText}
            <Button type="submit" size="lg" className="mt-1 w-full" disabled={busy}>
              {t.loginCodeSubmit}
            </Button>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Button kind="ghost" onClick={switchCodeKind} disabled={busy}>
                {step === "app" ? t.loginUseRecovery : t.loginUseApp}
              </Button>
              <Button kind="ghost" onClick={() => backToPassword(null)} disabled={busy}>
                {t.loginBack}
              </Button>
            </div>
          </form>
        </>
      ) : (
        <>
      <h1 className="text-[26px] leading-tight font-bold tracking-[-0.03em]">{t.loginTitleOf(boot.panel.brand.name)}</h1>
      <p className="mt-1.5 text-sm text-ink-3">{t.loginSub}</p>
      <form className="mt-6 flex flex-col gap-4" onSubmit={submit} noValidate>
        {error && <Banner tone="bad" role="alert" title={error} />}
        <div className="flex flex-col gap-1.5">
          {/* TextInput draws its own <label> box: the visible label is a sibling, tied by id. */}
          <label className="text-sm font-semibold" htmlFor={`${id}-email`}>
            {t.loginEmail}
          </label>
          <TextInput
            id={`${id}-email`}
            type="email"
            autoComplete="username"
            required
            invalid={fieldError !== null}
            aria-invalid={fieldError !== null || undefined}
            aria-describedby={fieldError ? `${id}-field-error` : undefined}
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
          {fieldErrorText}
        </div>
        <div className="flex flex-col gap-1.5">
          <label className="text-sm font-semibold" htmlFor={`${id}-password`}>
            {t.loginPassword}
          </label>
          <TextInput
            id={`${id}-password`}
            type="password"
            autoComplete="current-password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </div>
        {boot.password_reset ? (
          <div
            className={cx("flex flex-wrap items-center gap-x-4 gap-y-2", external ? "justify-end" : "justify-between")}
          >
            {!external && <Checkbox checked={remember} onChange={setRemember} label={t.loginRemember} />}
            <Link
              href={`${normalizeBase(base)}/forgot-password`}
              className={cx("rounded-tile text-sm font-semibold text-brand-ink hover:underline", FOCUS_RING)}
            >
              {t.forgotPasswordLink}
            </Link>
          </div>
        ) : (
          !external && <Checkbox checked={remember} onChange={setRemember} label={t.loginRemember} />
        )}
        <Button type="submit" size="lg" className="mt-1 w-full" disabled={busy}>
          {t.loginSubmit}
        </Button>
      </form>
      {demos.length > 0 && (
        <section aria-labelledby={`${id}-demo`} className="@container/demo mt-6 border-t border-line pt-5">
          <h2
            id={`${id}-demo`}
            className="text-center text-[11.5px] font-semibold tracking-[0.08em] text-ink-3 uppercase"
          >
            {t.loginDemoQuick}
          </h2>
          <ul className="mt-3 grid grid-cols-2 gap-2 @min-[360px]/demo:grid-cols-3">
            {demos.map((demo) => {
              const running = demoBusy === demo.email;
              return (
                <li key={demo.email} className="min-w-0">
                  <button
                    type="button"
                    disabled={busy}
                    aria-busy={running || undefined}
                    title={`${demo.label} · ${demo.email}`}
                    onClick={() => signInAsDemo(demo)}
                    className={cx(
                      "flex h-full min-h-14 w-full min-w-0 flex-col items-start justify-center gap-0.5 rounded-tile border bg-panel px-2.5 py-2 text-left disabled:cursor-default",
                      running ? "border-brand-ink" : "border-line enabled:hover:border-ink-4",
                      busy && !running && "opacity-60",
                      FOCUS_RING,
                    )}
                  >
                    <span className="sr-only">{t.loginDemoAs} </span>
                    <span className="flex w-full min-w-0 items-center gap-1.5">
                      <span className="min-w-0 flex-1 truncate text-[11px] font-bold tracking-[0.02em] text-ink uppercase">
                        {demo.label}
                      </span>
                      {running && (
                        <Loader2 aria-hidden="true" className="size-3.5 shrink-0 animate-spin text-brand-ink" strokeWidth={2} />
                      )}
                    </span>
                    <span className="w-full min-w-0 truncate text-xs text-ink-3">{demo.email}</span>
                  </button>
                </li>
              );
            })}
          </ul>
          <p className="mt-3 text-center text-xs text-ink-3">{t.loginDemoNote}</p>
        </section>
      )}
        </>
      )}
    </AuthPageLayout>
  );
}
