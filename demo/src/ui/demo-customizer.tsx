// Demo customizer mounted in its own React root (`#tinoleaf-demo-tools`, outside `#tinoleaf`):
// - Desktop (>= 1025 px, `desk:`, when sidebar is present): docked at the bottom of the left sidebar, matching menu
//   item width and sidebar chrome tokens, with full "Đổi ngành, đổi màu" text + icon; collapses to an icon button
//   with a tooltip when the sidebar is collapsed (`<html data-mini="1">`).
// - Below 1025 px (or on auth screens without a sidebar): circular 44x44 px button at the bottom-right corner
//   (16 px inset), shifting up when a floating SaveBar is visible and hiding whenever any dialog/drawer is open.
// - Opens a `Drawer` titled "Đổi ngành, đổi màu" with:
//   1. Ngành (2-column grid even with 12 industries)
//   2. Sáng, tối, theo máy
//   3. Bộ màu / Phông chữ / Kiểu góc (reuses `AppearanceSections` directly without a redundant wrapper heading)
//   4. Đặt lại (resets both in-memory records and appearance/theme to defaults)
import { TextProvider } from "@renderer/i18n";
import { createRouterLink } from "@renderer/router-link";
import { parseRoute, useLocation, type Router } from "@renderer/router";
import type { PanelInfo } from "@renderer/schema";
import { useTheme, type ThemeMode } from "@renderer/shell/use-theme";
import { isAuthRoute } from "@renderer/theme/appearance";
import { AppearanceSections } from "@renderer/theme/appearance-drawer";
import {
  Button,
  Drawer,
  DuoIcon,
  FOCUS_RING,
  Segmented,
  TinoUIProvider,
  cx,
  type DuoIconName,
} from "@tino/ui";
import { Check, RotateCcw } from "lucide-react";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { useDemoGlobalAppearance } from "../appearance-sync";
import type { DemoIndustryCatalogEntry } from "../industries/catalog";

export interface DemoCustomizerProps {
  readonly industries: readonly DemoIndustryCatalogEntry[];
  readonly activeIndustryId: string;
  readonly panel: PanelInfo;
  readonly router: Router;
  readonly onSwitchIndustry: (industryId: string) => void;
  readonly onResetAll: () => void;
}

interface HostDomFlags {
  readonly hasOverlay: boolean;
  readonly hasFloatingSaveBar: boolean;
}

function readHostDomFlags(): HostDomFlags {
  if (typeof document === "undefined") {
    return { hasOverlay: false, hasFloatingSaveBar: false };
  }
  const navOpen = document.documentElement.getAttribute("data-nav") === "open";
  const appRoot = document.getElementById("tinoleaf");
  const dialogOpen = Boolean(appRoot?.querySelector('[role="dialog"], [role="alertdialog"]'));
  const floatingSave = Boolean(appRoot?.querySelector('[data-save-bar="floating"]'));
  return {
    hasOverlay: navOpen || dialogOpen,
    hasFloatingSaveBar: floatingSave,
  };
}

export function DemoCustomizer({
  industries,
  activeIndustryId,
  panel,
  router,
  onSwitchIndustry,
  onResetAll,
}: DemoCustomizerProps) {
  const [open, setOpen] = useState(false);
  const [domFlags, setDomFlags] = useState<HostDomFlags>(readHostDomFlags);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const sectionId = useId();
  const location = useLocation(router);
  const { theme, mode, setMode } = useTheme();
  const appearance = useDemoGlobalAppearance(panel);
  const link = useMemo(() => createRouterLink(router), [router]);

  const onAuthScreen = useMemo(() => {
    const route = parseRoute(location.pathname, panel.path, true);
    return isAuthRoute(route.name);
  }, [location.pathname, panel.path]);

  useEffect(() => {
    if (typeof MutationObserver === "undefined") return;
    const sync = () => {
      const next = readHostDomFlags();
      setDomFlags((prev) =>
        prev.hasOverlay === next.hasOverlay && prev.hasFloatingSaveBar === next.hasFloatingSaveBar ? prev : next,
      );
    };
    sync();
    const observer = new MutationObserver(sync);
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ["data-nav"] });
    const appRoot = document.getElementById("tinoleaf");
    if (appRoot) {
      observer.observe(appRoot, { childList: true, subtree: true });
    }
    return () => observer.disconnect();
  }, []);

  const closeDrawer = () => {
    setOpen(false);
    window.requestAnimationFrame(() => {
      triggerRef.current?.focus();
    });
  };

  const handlePickIndustry = (nextId: string) => {
    setOpen(false);
    if (nextId !== activeIndustryId) {
      onSwitchIndustry(nextId);
    } else {
      window.requestAnimationFrame(() => {
        triggerRef.current?.focus();
      });
    }
  };

  const hideTrigger = open || domFlags.hasOverlay;
  const fabBottomClass = domFlags.hasFloatingSaveBar ? "bottom-20" : "bottom-4";

  return (
    <TextProvider locale={panel.locale}>
      <TinoUIProvider link={link} navigate={router.navigate}>
        <button
          ref={triggerRef}
          type="button"
          title="Đổi ngành, đổi màu"
          aria-label="Đổi ngành, đổi màu"
          aria-haspopup="dialog"
          aria-expanded={open}
          onClick={() => setOpen(true)}
          className={cx(
            "group fixed z-41 flex items-center transition-colors",
            // Below 1025 px (or on auth screens with no sidebar): 44x44 px circular FAB at bottom-right (16 px inset)
            "right-4 size-11 justify-center rounded-full bg-brand-fill text-on-brand shadow-pop ring-1 ring-on-brand/20 hover:bg-brand-fill-hover",
            fabBottomClass,
            // >= 1025 px (`desk:`) when sidebar is open: docked at the bottom of the left sidebar
            !onAuthScreen &&
              "desk:right-auto desk:bottom-4 desk:left-[14px] desk:h-10 desk:w-[calc(var(--side-el-w)-28px)] desk:justify-start desk:gap-3 desk:rounded-nav desk:bg-frame-ctl desk:px-3 desk:text-sm desk:font-semibold desk:text-frame-ink desk:shadow-none desk:ring-1 desk:ring-frame-div desk:ring-inset desk:hover:bg-frame-hover desk:[--color-focus:var(--color-frame-ink)]",
            // Collapsed sidebar (`mini:` at >= 1025 px): icon button centered in 84 px rail
            !onAuthScreen &&
              "mini:left-2 mini:h-11 mini:w-[calc(var(--side-el-w)-16px)] mini:justify-center mini:px-0",
            hideTrigger && "hidden",
            FOCUS_RING,
          )}
        >
          <DuoIcon
            name="sliders"
            className={cx(
              "size-5 shrink-0",
              !onAuthScreen && "desk:text-frame-ink-2 desk:group-hover:text-frame-ink",
            )}
          />
          {!onAuthScreen && (
            <>
              <span className="hidden truncate desk:inline mini:hidden">Đổi ngành, đổi màu</span>
              <span
                aria-hidden="true"
                className="pointer-events-none absolute top-1/2 left-full ml-2.5 hidden -translate-y-1/2 rounded-lg bg-frame-tip px-2.5 py-1.5 text-xs font-semibold whitespace-nowrap text-frame-tip-fg shadow-pop mini:group-hover:block mini:group-focus-visible:block"
              >
                Đổi ngành, đổi màu
              </span>
            </>
          )}
        </button>

        <Drawer
          open={open}
          onClose={closeDrawer}
          size="lg"
          title="Đổi ngành, đổi màu"
          sub="Chuyển nhanh giữa các ngành, thử bộ màu giao diện hoặc khôi phục dữ liệu mẫu."
        >
          <div className="flex flex-col gap-6">
            {/* 1. Ngành (always 2 columns even with 12 industries) */}
            <section aria-labelledby={`${sectionId}-industries`} className="flex flex-col gap-2.5">
              <div className="flex items-baseline justify-between gap-2">
                <h3 id={`${sectionId}-industries`} className="text-sm font-semibold text-ink">
                  Ngành
                </h3>
                <a
                  href="/demo"
                  onClick={(e) => {
                    e.preventDefault();
                    setOpen(false);
                    router.navigate("/demo");
                  }}
                  className={cx(
                    "rounded-sm text-xs font-semibold text-brand-ink underline-offset-2 hover:underline",
                    FOCUS_RING,
                  )}
                >
                  Xem tất cả ngành
                </a>
              </div>
              <div role="list" aria-labelledby={`${sectionId}-industries`} className="grid grid-cols-2 gap-1.5">
                {industries.map((item) => {
                  const active = item.id === activeIndustryId;
                  return (
                    <div key={item.id} role="listitem">
                      <button
                        type="button"
                        aria-current={active ? "true" : undefined}
                        onClick={() => handlePickIndustry(item.id)}
                        className={cx(
                          "flex min-h-11 w-full min-w-0 items-center gap-2 rounded-tile px-2.5 py-1.5 text-left ring-inset transition-shadow sm:gap-2.5 sm:px-3 desk:min-h-10",
                          FOCUS_RING,
                          active
                            ? "bg-brand-50 font-semibold text-ink ring-[1.5px] ring-brand-ink"
                            : "bg-panel font-medium text-ink-2 ring-1 ring-line-strong hover:bg-panel-2 hover:text-ink",
                        )}
                      >
                        <DuoIcon name={item.icon as DuoIconName} className="size-[18px] shrink-0" />
                        <span className="min-w-0 flex-1 truncate text-[12.5px] sm:text-[13px]">{item.shortName}</span>
                        <span
                          aria-hidden="true"
                          data-palette-swatch={item.palette}
                          className="inline-flex shrink-0 items-center"
                        >
                          <i className="size-2.5 rounded-full bg-(--swatch-brand) ring-1 ring-line sm:size-3" />
                        </span>
                        <Check
                          aria-hidden="true"
                          className={cx("size-4 shrink-0 text-brand-ink max-sm:hidden", !active && "opacity-0")}
                          strokeWidth={2.2}
                        />
                      </button>
                    </div>
                  );
                })}
              </div>
            </section>

            {/* 2. Sáng, tối, theo máy (placed immediately after Ngành) */}
            <section aria-labelledby={`${sectionId}-theme`} className="flex flex-col gap-2 border-t border-line pt-5">
              <h3 id={`${sectionId}-theme`} className="text-sm font-semibold text-ink">
                Sáng, tối, theo máy
              </h3>
              <Segmented<ThemeMode>
                value={mode}
                onChange={setMode}
                label="Sáng, tối, theo máy"
                options={[
                  ["light", "Sáng"],
                  ["dark", "Tối"],
                  ["system", "Theo máy"],
                ]}
                className="w-fit max-w-full"
              />
            </section>

            {/* 3. Bộ màu, Phông chữ, Kiểu góc (reuses AppearanceSections directly without extra wrapper title) */}
            <div className="border-t border-line pt-5">
              <AppearanceSections
                active={open}
                panel={panel}
                theme={theme}
                appearance={appearance}
                showPreview={false}
              />
            </div>

            {/* 4. Đặt lại */}
            <section aria-labelledby={`${sectionId}-reset`} className="flex flex-col gap-2.5 border-t border-line pt-5">
              <h3 id={`${sectionId}-reset`} className="text-sm font-semibold text-ink">
                Đặt lại
              </h3>
              <p className="text-xs leading-relaxed text-ink-3">
                Đưa dữ liệu trong bộ nhớ và toàn bộ tuỳ chọn màu sắc, phông chữ, sáng tối về mặc định ban đầu của từng
                ngành.
              </p>
              <div>
                <Button
                  kind="secondary"
                  size="sm"
                  icon={<RotateCcw aria-hidden="true" className="size-4" strokeWidth={2} />}
                  onClick={onResetAll}
                >
                  Đặt lại dữ liệu và giao diện
                </Button>
              </div>
            </section>
          </div>
        </Drawer>
      </TinoUIProvider>
    </TextProvider>
  );
}
