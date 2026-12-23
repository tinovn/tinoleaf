// Root of the panel: data (react-query + API client), renderer text, tino-ui provider wired to the History API
// router, and the page of the current route.
import { QueryClientProvider, type QueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { TinoUIProvider, ToastProvider, useToast, type SearchParamsAdapter } from "./tino-ui";
import type { ApiClient } from "./api/client";
import { ApiContext } from "./api/queries";
import { AppBlocksContext, type AppBlocks } from "./app-blocks";
import { TextProvider, useText } from "./i18n";
import { getLocaleUiLabels } from "./i18n/registry";
import { useLocaleChoice } from "./i18n/use-locale";
import { reloadCurrentPage } from "./lazy/chunk-loader";
import { ForgotPasswordPage } from "./pages/forgot-password-page";
import { LoginPage } from "./pages/login-page";
import { ResetPasswordPage } from "./pages/reset-password-page";
import { SchemaPage } from "./pages/schema-page";
import { PanelShell } from "./shell/panel-shell";
import type { HostSearch } from "./shell/use-global-search";
import { useTheme } from "./shell/use-theme";
import { isAuthRoute, useAppearance } from "./theme/appearance";
import { pageHref, pageIdOf, parseRoute, RouterContext, useLocation, type Router } from "./router";
import { createRouterLink } from "./router-link";
import type { Boot } from "./schema";
import { NotFoundState } from "./states/api-error-view";

export interface AppProps {
  boot: Boot;
  router: Router;
  api: ApiClient;
  queryClient: QueryClient;
  /** Parts of the host application, see MountOptions. */
  blocks?: AppBlocks;
  topbarEnd?: ReactNode;
  overlays?: ReactNode;
  search?: HostSearch;
}

const NO_BLOCKS: AppBlocks = {};

function LocaleLoadErrorToast({ count }: { count: number }) {
  const toast = useToast();
  const t = useText();
  useEffect(() => {
    if (count === 0) return;
    toast({
      tone: "bad",
      title: t.chunkLoadFailedTitle,
      text: t.chunkLoadFailedText,
      duration: 0,
      action: { label: t.chunkReloadPage, onClick: reloadCurrentPage },
    });
  }, [count, toast, t]);
  return null;
}

export function App({ boot, router, api, queryClient, blocks = NO_BLOCKS, topbarEnd, overlays, search }: AppProps) {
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
  const [localeFailCount, setLocaleFailCount] = useState(0);
  const handleLocaleError = useCallback(() => setLocaleFailCount((n) => n + 1), []);
  const [locale, setLocale] = useLocaleChoice(boot.panel, handleLocaleError);
  const frame = { boot, theme, onToggleTheme: toggle, onLocale: setLocale };

  return (
    <QueryClientProvider client={queryClient}>
      <ApiContext.Provider value={api}>
        <RouterContext.Provider value={router}>
          <TextProvider locale={locale}>
            <TinoUIProvider
              link={link}
              navigate={router.navigate}
              labels={getLocaleUiLabels(locale)}
              searchParams={searchParams}
            >
              <ToastProvider>
                <LocaleLoadErrorToast count={localeFailCount} />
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
                    topbarEnd={topbarEnd}
                    overlays={overlays}
                    search={search}
                  >
                    <AppBlocksContext.Provider value={blocks}>
                      {pageId === null ? <NotFoundState home={pageHref(boot.panel.path, "")} /> : <SchemaPage key={pageId} pageId={pageId} />}
                    </AppBlocksContext.Provider>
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
