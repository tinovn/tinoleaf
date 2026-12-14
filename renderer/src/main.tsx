// Entry of tinoleaf.js: reads Boot from <div id="tinoleaf" data-boot>, then mounts the panel.
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./styles.css";
import { createApiClient } from "./api/client";
import { createQueryClient } from "./api/queries";
import { createSessionGuard } from "./api/session-guard";
import { App } from "./app";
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

// Before the first paint, so a dark page never flashes light.
applyTheme(initialTheme());

const root = document.getElementById("tinoleaf");
if (root) {
  try {
    mount(root, parseBoot(root.dataset.boot));
  } catch (error) {
    // No React tree to draw an error with: one plain line, never HTML.
    root.textContent = error instanceof Error ? error.message : String(error);
    throw error;
  }
}
