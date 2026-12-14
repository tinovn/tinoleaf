// Sign-in page, drawn from Boot only (no _schema). _login answers 204, then _me records the user
// (http-contract.md §4). 422: the server sends one shared error for every cause; its field text is shown as is.
import { useQueryClient } from "@tanstack/react-query";
import { useId, useState, type FormEvent } from "react";
import { AuthHero, AuthLayout, Banner, Button, Checkbox, DuoIcon, IconButton, TextInput } from "../tino-ui";
import { isApiError } from "../api/errors";
import { queryKeys, useApi } from "../api/queries";
import { retryAfterText, useText, type Text } from "../i18n";
import { pageHref, safeNext, type Router } from "../router";
import type { Boot, Locale } from "../schema";
import { LoginArt } from "../brand/login-art";
import { PanelLogo } from "../brand/tinoleaf-logo";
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

export function LoginPage({ boot, router, next, theme, onToggleTheme, onLocale }: LoginPageProps) {
  const t = useText();
  const api = useApi();
  const queryClient = useQueryClient();
  const id = useId();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [remember, setRemember] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const base = boot.panel.path;

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api.login({ email, password, ...(remember ? { remember: true } : {}) });
      // Nothing cached from before the sign-in may be shown to this session.
      queryClient.clear();
      await queryClient.fetchQuery({ queryKey: queryKeys.me(), queryFn: () => api.me() });
      router.navigate(safeNext(next, base) ?? pageHref(base, ""), { replace: true });
    } catch (err) {
      setError(loginError(t, err));
    } finally {
      setBusy(false);
    }
  };

  // overflow-x-clip: the tooltip of the theme button at the right edge must not scroll a narrow screen sideways
  // (AppFrame clips, AuthLayout of tino-ui 2.11.3 does not; reports/yeu-cau-design-system.md item 4).
  return (
    <div className="overflow-x-clip">
      <AuthLayout
        brand={{ logo: <PanelLogo brand={boot.panel.brand} />, name: boot.panel.brand.name }}
        hero={<AuthHero canvas={<LoginArt />} label={t.loginHeroLabel} title={t.loginHeroTitle} text={t.loginHeroText} />}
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
      </AuthLayout>
    </div>
  );
}
