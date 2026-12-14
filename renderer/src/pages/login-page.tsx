// Sign-in page, drawn from Boot only (no _schema). _login answers 204, then _me records the user
// (http-contract.md §4). 422: the server sends one shared error for every cause; its field text is shown as is.
import { useQueryClient } from "@tanstack/react-query";
import { useId, useState, type FormEvent } from "react";
import { Banner, Button, Checkbox, TextInput } from "../tino-ui";
import { isApiError } from "../api/errors";
import { queryKeys, useApi } from "../api/queries";
import { retryAfterText, useText, type Text } from "../i18n";
import { pageHref, safeNext, type Router } from "../router";
import type { Boot } from "../schema";

function loginError(t: Text, error: unknown): string {
  if (isApiError(error, "validation")) return Object.values(error.fieldErrors).flat()[0] ?? t.loginFailed;
  if (isApiError(error, "throttled")) return `${t.throttledTitle}. ${retryAfterText(t, error.retryAfter)}`;
  if (isApiError(error, "session-refreshed")) return t.sessionRefreshed;
  if (isApiError(error, "network")) return t.networkErrorText;
  return t.serverErrorText;
}

export function LoginPage({ boot, router, next }: { boot: Boot; router: Router; next: string | null }) {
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

  return (
    <main className="mx-auto flex min-h-dvh max-w-[400px] flex-col justify-center gap-6 px-5 py-10">
      <div>
        <p className="text-[13px] font-semibold text-ink-3">{boot.panel.brand.name}</p>
        <h1 className="mt-1 text-2xl font-[750] tracking-[-0.02em]">{t.loginTitle}</h1>
      </div>
      {error && <Banner tone="bad" role="alert" title={error} />}
      <form className="flex flex-col gap-4" onSubmit={submit} noValidate>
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
        <Button type="submit" disabled={busy}>
          {t.loginSubmit}
        </Button>
      </form>
    </main>
  );
}
