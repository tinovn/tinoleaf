// Application bootstrap: reads Boot from <div id="tinoleaf" data-boot>, applies theme and appearance tokens
// synchronously before paint, preloads a non-default locale chunk when configured, and mounts React.
// The embedded bundle calls mount({}) (main.tsx); a host application calls it with its own parts.
import { StrictMode, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { createApiClient } from "./api/client";
import { createQueryClient } from "./api/queries";
import { createSessionGuard } from "./api/session-guard";
import { App } from "./app";
import type { AppBlocks } from "./app-blocks";
import { ensureLocaleLoaded, isLocaleLoaded } from "./i18n/registry";
import { readStoredLocale } from "./i18n/use-locale";
import { createRouter, goToLogin, parseRoute } from "./router";
import { parseBoot, type Boot, type Me } from "./schema";
import type { HostSearch } from "./shell/use-global-search";
import { applyTheme, initialTheme } from "./shell/use-theme";
import { applyAppearance, isAuthRoute, readStoredAppearance, resolveAppearance } from "./theme/appearance";

export interface MountOptions {
  /** Components the server refers to by name in `app` blocks and `app` entries. */
  blocks?: AppBlocks;
  /** Drawn in the top bar right before the account button, while signed in. */
  topbarEnd?: ReactNode;
  /** Always on screen while signed in, kept across pages (incoming call, floating messages). */
  overlays?: ReactNode;
  /** Search of the application: the top bar box shows on every page and lists its results after the menu matches. */
  search?: HostSearch;
  /** A user is known: after signing in, or when the page opens on a live session. Once per session. */
  onSignedIn?: (me: Me) => void;
  /** The session is over: signed out, or it expired and the login page opened. */
  onSignedOut?: () => void;
}

function render(root: HTMLElement, boot: Boot, options: MountOptions) {
  root.dataset.mounts = String((Number(root.dataset.mounts ?? "0") || 0) + 1);
  const base = boot.panel.path;
  const router = createRouter();
  const guard = createSessionGuard({
    reload: router.reload,
    toLogin: () => goToLogin(router, base),
    onSignedIn: options.onSignedIn,
    onSignedOut: options.onSignedOut,
  });
  const api = createApiClient({ base, guard });
  createRoot(root).render(
    <StrictMode>
      <App
        boot={boot}
        router={router}
        api={api}
        queryClient={createQueryClient()}
        blocks={options.blocks}
        topbarEnd={options.topbarEnd}
        overlays={options.overlays}
        search={options.search}
      />
    </StrictMode>,
  );
}

/** Mounts the panel into `#tinoleaf`. Call it once, from the entry module. */
export function mount(options: MountOptions = {}): void {
  // Before the first paint, so dark mode, custom brand colours, or saved appearance never flash the default.
  const initial = initialTheme();
  applyTheme(initial);

  const root = document.getElementById("tinoleaf");
  if (!root) return;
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
        .finally(() => render(root, boot, options));
    } else {
      render(root, boot, options);
    }
  } catch (error) {
    // No React tree to draw an error with: one plain line, never HTML.
    root.textContent = error instanceof Error ? error.message : String(error);
    throw error;
  }
}
