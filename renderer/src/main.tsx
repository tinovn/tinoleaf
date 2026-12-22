// Application bootstrap invoked from src/entry.ts: reads Boot from <div id="tinoleaf" data-boot>, applies theme and
// appearance tokens synchronously before paint, preloads a non-default locale chunk when configured, and mounts React.
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./styles.css";
import { createApiClient } from "./api/client";
import { createQueryClient } from "./api/queries";
import { createSessionGuard } from "./api/session-guard";
import { App } from "./app";
import { ensureLocaleLoaded, isLocaleLoaded } from "./i18n/registry";
import { readStoredLocale } from "./i18n/use-locale";
import { createRouter, goToLogin, parseRoute } from "./router";
import { parseBoot, type Boot } from "./schema";
import { applyTheme, initialTheme } from "./shell/use-theme";
import { applyAppearance, isAuthRoute, readStoredAppearance, resolveAppearance } from "./theme/appearance";

function mount(root: HTMLElement, boot: Boot) {
  root.dataset.mounts = String((Number(root.dataset.mounts ?? "0") || 0) + 1);
  const base = boot.panel.path;
  const router = createRouter();
  const guard = createSessionGuard({ reload: router.reload, toLogin: () => goToLogin(router, base) });
  const api = createApiClient({ base, guard });
  createRoot(root).render(
    <StrictMode>
      <App boot={boot} router={router} api={api} queryClient={createQueryClient()} />
    </StrictMode>,
  );
}

// Before the first paint, so dark mode, custom brand colours, or saved appearance never flash the default.
const initial = initialTheme();
applyTheme(initial);

const root = document.getElementById("tinoleaf");
if (root) {
  try {
    const boot = parseBoot(root.dataset.boot);
    const route = parseRoute(window.location.pathname, boot.panel.path, boot.password_reset === true);
    const stored = boot.panel.appearance?.user_choice ? readStoredAppearance(boot.panel.id) : {};
    const resolved = resolveAppearance(boot.panel, stored, isAuthRoute(route.name));
    applyAppearance(resolved, initial);
    const initialLocale = readStoredLocale() ?? boot.panel.locale;
    if (!isLocaleLoaded(initialLocale)) {
      void ensureLocaleLoaded(initialLocale)
        .catch(() => undefined)
        .finally(() => mount(root, boot));
    } else {
      mount(root, boot);
    }
  } catch (error) {
    // No React tree to draw an error with: one plain line, never HTML.
    root.textContent = error instanceof Error ? error.message : String(error);
    throw error;
  }
}
