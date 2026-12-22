// Root of the panel: data (react-query + API client), renderer text, tino-ui provider wired to the History API
// router, and the page of the current route.
import { QueryClientProvider, type QueryClient } from "@tanstack/react-query";
import { useMemo } from "react";
import { labelsEn, TinoUIProvider, ToastProvider, type SearchParamsAdapter } from "./tino-ui";
import type { ApiClient } from "./api/client";
import { ApiContext } from "./api/queries";
import { TextProvider } from "./i18n";
import { useLocaleChoice } from "./i18n/use-locale";
import { ForgotPasswordPage } from "./pages/forgot-password-page";
import { LoginPage } from "./pages/login-page";
import { ResetPasswordPage } from "./pages/reset-password-page";
import { SchemaPage } from "./pages/schema-page";
import { PanelShell } from "./shell/panel-shell";
import { useTheme } from "./shell/use-theme";
import { isAuthRoute, useAppearance } from "./theme/appearance";
import { pageIdOf, parseRoute, RouterContext, useLocation, type Router } from "./router";
import { createRouterLink } from "./router-link";
import type { Boot } from "./schema";
import { NotFoundState } from "./states/api-error-view";

export interface AppProps {
  boot: Boot;
  router: Router;
  api: ApiClient;
  queryClient: QueryClient;
}

export function App({ boot, router, api, queryClient }: AppProps) {
  const location = useLocation(router);
  const route = parseRoute(location.pathname, boot.panel.path, boot.password_reset === true);
  const link = useMemo(() => createRouterLink(router), [router]);
  const searchParams = useMemo<SearchParamsAdapter>(
    () => ({
      params: location.params,
      setParams: (next, options) => {
        const query = next.toString();
        router.navigate(`${location.pathname}${query ? `?${query}` : ""}`, { replace: options?.replace !== false });
      },
    }),
    [location, router],
  );
  const pageId = pageIdOf(route);
  const { theme, mode, setMode, toggle } = useTheme();
  const appearance = useAppearance(boot.panel, theme, isAuthRoute(route.name));
  const [locale, setLocale] = useLocaleChoice(boot.panel.locale);
  const frame = { boot, theme, onToggleTheme: toggle, onLocale: setLocale };

  return (
    <QueryClientProvider client={queryClient}>
      <ApiContext.Provider value={api}>
        <RouterContext.Provider value={router}>
          <TextProvider locale={locale}>
            <TinoUIProvider
              link={link}
              navigate={router.navigate}
              labels={locale === "en" ? labelsEn : undefined}
              searchParams={searchParams}
            >
              <ToastProvider>
                {route.name === "login" ? (
                  <LoginPage {...frame} router={router} next={location.params.get("next")} />
                ) : route.name === "forgot-password" ? (
                  <ForgotPasswordPage {...frame} />
                ) : route.name === "reset-password" ? (
                  <ResetPasswordPage {...frame} router={router} />
                ) : (
                  <PanelShell
                    boot={boot}
                    route={route}
                    pageId={pageId}
                    pathname={location.pathname}
                    theme={theme}
                    themeMode={mode}
                    onThemeModeChange={setMode}
                    onToggleTheme={toggle}
                    onLocale={setLocale}
                    appearance={appearance}
                  >
                    {pageId === null ? <NotFoundState /> : <SchemaPage key={pageId} pageId={pageId} />}
                  </PanelShell>
                )}
              </ToastProvider>
            </TinoUIProvider>
          </TextProvider>
        </RouterContext.Provider>
      </ApiContext.Provider>
    </QueryClientProvider>
  );
}
