// Entry point of `@tinoleaf/demo`:
// - Mounts `#tinoleaf` (either `/demo` industry selection grid or the real Tinoleaf `<App>` wired to the active
//   industry's in-memory mock server via `createApiClient({ base, guard, fetch, cookie })`).
// - Mounts `#tinoleaf-demo-tools` as an independent React tree outside `#tinoleaf` for the right-edge "Đổi ngành, đổi màu"
//   drawer whenever viewing an industry panel.
// - Manages per-page `<title>` and `<meta name="robots" content="noindex">` for industry routes.
import { createApiClient, type ApiClient } from "@renderer/api/client";
import { createQueryClient } from "@renderer/api/queries";
import { createSessionGuard } from "@renderer/api/session-guard";
import { App } from "@renderer/app";
import { ensureLocaleLoaded, isLocaleLoaded } from "@renderer/i18n/registry";
import { readStoredLocale } from "@renderer/i18n/use-locale";
import { createRouter, goToLogin, parseRoute, useLocation, type Router } from "@renderer/router";
import { applyTheme, initialTheme } from "@renderer/shell/use-theme";
import { applyAppearance, isAuthRoute, resolveAppearance } from "@renderer/theme/appearance";
import type { QueryClient } from "@tanstack/react-query";
import { StrictMode, useCallback, useEffect, useRef, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import "./styles.css";
import { ensureIndustryAppearanceSynced, resetAllDemoAppearanceAndTheme } from "./appearance-sync";
import { DEMO_INDUSTRIES, findCatalogIndustry } from "./industries/catalog";
import { createIndustryServer, type IndustryServer } from "./server/mock-server";
import { DemoCustomizer } from "./ui/demo-customizer";
import { DemoHubPage } from "./ui/demo-hub-page";

interface ActiveIndustryRuntime {
  readonly id: string;
  readonly server: IndustryServer;
  readonly api: ApiClient;
  readonly queryClient: QueryClient;
}

function parseDemoPath(pathname: string): { kind: "hub" } | { kind: "industry"; id: string } | { kind: "unknown" } {
  const clean = pathname.replace(/\/+$/, "") || "/";
  if (clean === "/demo") return { kind: "hub" };
  if (!clean.startsWith("/demo/")) return { kind: "unknown" };
  const after = clean.slice("/demo/".length);
  const firstSeg = after.split("/")[0] ?? "";
  if (!firstSeg) return { kind: "hub" };
  let decoded: string;
  try {
    decoded = decodeURIComponent(firstSeg);
  } catch {
    return { kind: "unknown" };
  }
  return findCatalogIndustry(decoded) ? { kind: "industry", id: decoded } : { kind: "unknown" };
}

function syncDocumentHead(industryName: string | null): void {
  if (industryName === null) {
    document.title = "Bản dùng thử nhiều ngành · Tinoleaf";
    const existing = document.head.querySelector('meta[name="robots"]');
    existing?.remove();
    return;
  }
  document.title = `${industryName} · Bản dùng thử Tinoleaf`;
  let meta = document.head.querySelector<HTMLMetaElement>('meta[name="robots"]');
  if (!meta) {
    meta = document.createElement("meta");
    meta.name = "robots";
    document.head.appendChild(meta);
  }
  meta.content = "noindex";
}

function DemoRoot({
  router,
  toolsRoot,
}: {
  readonly router: Router;
  readonly toolsRoot: Root | null;
}) {
  const location = useLocation(router);
  const parsed = parseDemoPath(location.pathname);
  const serversRef = useRef<Map<string, IndustryServer>>(new Map());
  const [runtime, setRuntime] = useState<ActiveIndustryRuntime | null>(null);
  const [resetEpoch, setResetEpoch] = useState(0);

  // Unknown `/demo/<slug>` immediately redirects to `/demo`.
  useEffect(() => {
    if (parsed.kind === "unknown") {
      router.navigate("/demo", { replace: true });
    }
  }, [parsed.kind, router]);

  const targetIndustryId = parsed.kind === "industry" ? parsed.id : null;
  const activeRuntime = targetIndustryId && runtime?.id === targetIndustryId ? runtime : null;

  useEffect(() => {
    if (!targetIndustryId) {
      syncDocumentHead(null);
      return;
    }

    const entry = findCatalogIndustry(targetIndustryId);
    if (!entry) return;
    syncDocumentHead(entry.name);

    let cancelled = false;
    void entry.load().then(async ({ default: definition }) => {
      if (cancelled) return;
      let server = serversRef.current.get(definition.id);
      if (!server) {
        server = createIndustryServer(definition);
        serversRef.current.set(definition.id, server);
      }

      const stored = ensureIndustryAppearanceSynced(server.boot.panel.id);
      const route = parseRoute(window.location.pathname, server.basePath, server.boot.password_reset === true);
      const resolved = resolveAppearance(server.boot.panel, stored, isAuthRoute(route.name));
      applyAppearance(resolved, initialTheme());

      const initialLocale = readStoredLocale() ?? server.boot.panel.locale;
      if (!isLocaleLoaded(initialLocale)) {
        await ensureLocaleLoaded(initialLocale).catch(() => undefined);
      }
      if (cancelled) return;

      const guard = createSessionGuard({
        reload: router.reload,
        toLogin: () => goToLogin(router, server!.basePath),
      });
      const api = createApiClient({
        base: server.basePath,
        guard,
        fetch: server.fetch,
        cookie: server.cookie,
      });
      const queryClient = createQueryClient();
      setRuntime({ id: definition.id, server, api, queryClient });
    });

    return () => {
      cancelled = true;
    };
  }, [targetIndustryId, router, resetEpoch]);

  const handleSwitchIndustry = useCallback(
    (nextIndustryId: string) => {
      router.navigate(`/demo/${nextIndustryId}`);
    },
    [router],
  );

  const handleResetAll = useCallback(() => {
    for (const srv of serversRef.current.values()) {
      srv.reset();
    }
    resetAllDemoAppearanceAndTheme(activeRuntime?.server.boot.panel);
    activeRuntime?.queryClient.clear();
    setResetEpoch((n) => n + 1);
  }, [activeRuntime]);

  // Keep the separate `#tinoleaf-demo-tools` React tree outside `#tinoleaf` synced with the active industry.
  useEffect(() => {
    if (!toolsRoot) return;
    if (!activeRuntime || parsed.kind !== "industry") {
      toolsRoot.render(null);
      return;
    }
    toolsRoot.render(
      <StrictMode>
        <DemoCustomizer
          industries={DEMO_INDUSTRIES}
          activeIndustryId={activeRuntime.id}
          panel={activeRuntime.server.boot.panel}
          router={router}
          onSwitchIndustry={handleSwitchIndustry}
          onResetAll={handleResetAll}
        />
      </StrictMode>,
    );
  }, [toolsRoot, activeRuntime, parsed, router, handleSwitchIndustry, handleResetAll]);

  if (parsed.kind === "hub" || parsed.kind === "unknown") {
    return <DemoHubPage industries={DEMO_INDUSTRIES} router={router} />;
  }

  if (!activeRuntime) {
    return (
      <div role="status" aria-live="polite" className="grid min-h-dvh place-items-center bg-bg text-sm text-ink-3">
        Đang nạp dữ liệu ngành...
      </div>
    );
  }

  return (
    <App
      key={`${activeRuntime.id}:${resetEpoch}`}
      boot={activeRuntime.server.boot}
      router={router}
      api={activeRuntime.api}
      queryClient={activeRuntime.queryClient}
    />
  );
}

applyTheme(initialTheme());

const appContainer = document.getElementById("tinoleaf");
const toolsContainer = document.getElementById("tinoleaf-demo-tools");

if (appContainer) {
  const router = createRouter();
  const toolsRoot = toolsContainer ? createRoot(toolsContainer) : null;
  createRoot(appContainer).render(
    <StrictMode>
      <DemoRoot router={router} toolsRoot={toolsRoot} />
    </StrictMode>,
  );
}
