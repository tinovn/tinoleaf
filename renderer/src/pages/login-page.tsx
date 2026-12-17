// Sign-in page, drawn from Boot only (no _schema). _login answers 204, then _me records the user
// (http-contract.md §4). 422: the server sends one shared error for every cause; its field text is shown as is.
// When the account has two-step sign-in, _login answers 200 {two_factor_required: true} and the page asks for the
// code (design system docs/dung-trong-app.md §6): the 6-digit code of the app, or one recovery code, sent to
// _login/2fa. The steps indicator shows only then, never before the server said there is a code step. 429 on the
// code drops the waiting sign-in on the server, so the page goes back to the password.
import { useQueryClient } from "@tanstack/react-query";
import { useId, useState, type FormEvent } from "react";
import {
  AuthHero,
  AuthLayout,
  Banner,
  Button,
  Checkbox,
  DuoIcon,
  IconButton,
  LoginSteps,
  OtpInput,
  TextInput,
} from "../tino-ui";
import { isApiError } from "../api/errors";
import { queryKeys, useApi } from "../api/queries";
import { retryAfterText, useText, type Text } from "../i18n";
import { pageHref, safeNext, type Router } from "../router";
import type { Boot, Locale } from "../schema";
import { LeafScene } from "../brand/leaf-scene";
import { LoginHeroLogo, PanelLogo, sameOriginLogo } from "../brand/tinoleaf-logo";
import { LangSwitch } from "../shell/lang-switch";
import type { Theme } from "../shell/use-theme";

function loginError(t: Text, error: unknown): string {
  if (isApiError(error, "validation")) return Object.values(error.fieldErrors).flat()[0] ?? t.loginFailed;
  if (isApiError(error, "throttled")) return `${t.throttledTitle}. ${retryAfterText(t, error.retryAfter)}`;
  if (isApiError(error, "session-refreshed")) return t.sessionRefreshed;
  if (isApiError(error, "network")) return t.networkErrorText;
  return t.serverErrorText;
}

export interface LoginPageProps {
  boot: Boot;
  router: Router;
  next: string | null;
  theme: Theme;
  onToggleTheme: () => void;
  onLocale: (locale: Locale) => void;
}

type Step = "password" | "app" | "recovery";

export function LoginPage({ boot, router, next, theme, onToggleTheme, onLocale }: LoginPageProps) {
  const t = useText();
  const api = useApi();
  const queryClient = useQueryClient();
  const id = useId();
  // A public demo lists its shared accounts in Boot; the first one fills the form.
  const demos = boot.demo_logins ?? [];
  const [email, setEmail] = useState(demos[0]?.email ?? "");
  const [password, setPassword] = useState(demos[0]?.password ?? "");
  const [remember, setRemember] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [step, setStep] = useState<Step>("password");
  const [code, setCode] = useState("");
  const [codeInvalid, setCodeInvalid] = useState(false);
  const base = boot.panel.path;
  const heroLogo = boot.panel.brand.login_scene ? null : sameOriginLogo(boot.panel.brand);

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
    setError(message);
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const challenge = await api.login({ email, password, ...(remember ? { remember: true } : {}) });
      if (challenge?.two_factor_required) {
        setStep("app");
        setCode("");
        return;
      }
      await signedIn();
    } catch (err) {
      setError(loginError(t, err));
    } finally {
      setBusy(false);
    }
  };

  const sendCode = async (value: string) => {
    if (busy) return;
    const typed = value.trim();
    if (step === "app" ? typed.length !== 6 : typed === "") {
      setError(t.loginCodeMissing);
      setCodeInvalid(true);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await api.loginTwoFactor(typed);
      await signedIn();
    } catch (err) {
      if (isApiError(err, "throttled")) {
        backToPassword(loginError(t, err));
        return;
      }
      setError(loginError(t, err));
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
    setError(null);
  };

  return (
    <AuthLayout
      area={boot.panel.area === "staff" ? "nhan-vien" : "khach"}
      brand={{ logo: <PanelLogo brand={boot.panel.brand} />, name: boot.panel.brand.name }}
      hero={
        <AuthHero
          canvas={
            heroLogo ? (
              <LoginHeroLogo src={heroLogo} name={boot.panel.brand.name} />
            ) : (
              <LeafScene chromeColor={boot.panel.brand.chrome_color} />
            )
          }
          label={heroLogo ? boot.panel.brand.name : t.loginHeroLabel}
          title={t.loginHeroTitle}
          text={t.loginHeroText}
        />
      }
      actions={
        <>
          <LangSwitch onChange={onLocale} className="max-sm:hidden" />
          <IconButton label={t.themeToggle} onClick={onToggleTheme}>
            <DuoIcon name={theme === "dark" ? "sun" : "moon"} className="size-5" />
          </IconButton>
        </>
      }
      foot={t.loginFoot}
    >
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
            {step === "app" ? (
              <OtpInput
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
                  value={code}
                  onChange={(e) => {
                    setCodeInvalid(false);
                    setCode(e.target.value);
                  }}
                />
              </div>
            )}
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
        {demos.length > 0 && (
          <fieldset className="flex flex-col gap-2">
            <legend className="mb-1 text-sm font-semibold">{t.loginDemoAccounts}</legend>
            <p className="text-sm text-ink-3">{t.loginDemoNote}</p>
            {demos.length > 1 &&
              demos.map((demo) => {
                const chosen = demo.email === email && demo.password === password;
                return (
                  <button
                    key={demo.email}
                    type="button"
                    aria-pressed={chosen}
                    onClick={() => {
                      setEmail(demo.email);
                      setPassword(demo.password);
                      setError(null);
                    }}
                    className={`flex min-h-11 flex-col items-start rounded-tile border px-3 py-2 text-left text-sm ${
                      chosen ? "border-brand bg-brand/10" : "border-line hover:border-ink-4"
                    }`}
                  >
                    <span className="font-semibold">{demo.label}</span>
                    <span className="text-ink-3">{demo.email}</span>
                  </button>
                );
              })}
          </fieldset>
        )}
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
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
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
        <Checkbox checked={remember} onChange={setRemember} label={t.loginRemember} />
        <Button type="submit" size="lg" className="mt-1 w-full" disabled={busy}>
          {t.loginSubmit}
        </Button>
      </form>
        </>
      )}
    </AuthLayout>
  );
}
