// Entry of tinoleaf.js: reads Boot from <div id="tinoleaf" data-boot>, then mounts the panel.
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./styles.css";
import { createApiClient } from "./api/client";
import { createQueryClient } from "./api/queries";
import { createSessionGuard } from "./api/session-guard";
import { App } from "./app";
import { applyBrandColor } from "./brand/brand-tokens";
import { applyChromeColor } from "./brand/chrome-tokens";
import { applyHeroColor } from "./brand/hero-tokens";
import { createRouter, goToLogin } from "./router";
import { applyTheme, initialTheme } from "./shell/use-theme";
import { parseBoot, type Boot } from "./schema";

function mount(root: HTMLElement, boot: Boot) {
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

// Before the first paint, so dark mode or a custom brand colour never flashes the default.
const initial = initialTheme();
applyTheme(initial);

const root = document.getElementById("tinoleaf");
if (root) {
  try {
    const boot = parseBoot(root.dataset.boot);
    applyBrandColor(boot.panel.brand.color, initial);
    applyChromeColor(boot.panel.brand.chrome_color, initial);
    applyHeroColor(boot.panel.brand.color, boot.panel.brand.chrome_color, initial);
    mount(root, boot);
  } catch (error) {
    // No React tree to draw an error with: one plain line, never HTML.
    root.textContent = error instanceof Error ? error.message : String(error);
    throw error;
  }
}
