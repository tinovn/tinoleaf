// Demo customizer mounted in its own React root (`#tinoleaf-demo-tools`, outside `#tinoleaf`):
// - Sticky right-edge trigger button at 50% viewport height (>= 44x44 px hit area, icon-only at 390 px, expanding
//   "Đổi ngành, đổi màu" label on hover/focus on wider screens; z-30 so it never covers Drawers, Dialogs, Pagination,
//   or floating SaveBar).
// - Opens a tino-ui `Drawer` with 4 sections:
//   1. Ngành (all registered industries with icon, palette dots, and active state)
//   2. Màu và chữ (reuses `AppearanceSections` from `renderer/src/theme/appearance-drawer.tsx`)
//   3. Sáng, tối, theo máy (`Segmented` synced via `useTheme`)
//   4. Đặt lại (resets both in-memory records and appearance/theme to defaults)
import { TextProvider } from "@renderer/i18n";
import { createRouterLink } from "@renderer/router-link";
import type { Router } from "@renderer/router";
import type { PanelInfo } from "@renderer/schema";
import { useTheme, type ThemeMode } from "@renderer/shell/use-theme";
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
import { useId, useMemo, useRef, useState } from "react";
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

export function DemoCustomizer({
  industries,
  activeIndustryId,
  panel,
  router,
  onSwitchIndustry,
  onResetAll,
}: DemoCustomizerProps) {
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const sectionId = useId();
  const { theme, mode, setMode } = useTheme();
  const appearance = useDemoGlobalAppearance(panel);
  const link = useMemo(() => createRouterLink(router), [router]);

  const closeDrawer = () => {
    setOpen(false);
    // Guarantee keyboard focus returns to the sticky trigger button when closed.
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

  const handleReset = () => {
    onResetAll();
  };

  return (
    <TextProvider locale={panel.locale}>
      <TinoUIProvider link={link} navigate={router.navigate}>
        <button
          ref={triggerRef}
          type="button"
          aria-label="Đổi ngành, đổi màu"
          aria-haspopup="dialog"
          aria-expanded={open}
          onClick={() => setOpen(true)}
          className={cx(
            "group fixed top-1/2 right-0 z-30 flex min-h-11 min-w-11 -translate-y-1/2 items-center justify-center gap-0 rounded-l-xl border border-r-0 border-line-strong bg-panel px-2.5 py-2.5 text-ink shadow-pop transition-all hover:bg-panel-2 sm:hover:gap-2 sm:hover:px-3.5 sm:focus-visible:gap-2 sm:focus-visible:px-3.5",
            open && "pointer-events-none opacity-0",
            FOCUS_RING,
          )}
        >
          <DuoIcon name="sliders" className="size-5 shrink-0 text-brand-ink" />
          <span className="max-w-0 overflow-hidden text-[13px] font-semibold whitespace-nowrap text-ink opacity-0 transition-all duration-150 max-sm:hidden sm:group-hover:max-w-44 sm:group-hover:opacity-100 sm:group-focus-visible:max-w-44 sm:group-focus-visible:opacity-100">
            Đổi ngành, đổi màu
          </span>
        </button>

        <Drawer
          open={open}
          onClose={closeDrawer}
          size="md"
          title="Tuỳ chọn bản dùng thử"
          sub="Chuyển nhanh giữa các ngành, thử bộ màu giao diện hoặc khôi phục dữ liệu mẫu."
        >
          <div className="flex flex-col gap-7">
            {/* 1. Ngành */}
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
              <div role="list" aria-labelledby={`${sectionId}-industries`} className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                {industries.map((item) => {
                  const active = item.id === activeIndustryId;
                  return (
                    <div key={item.id} role="listitem">
                      <button
                        type="button"
                        aria-current={active ? "true" : undefined}
                        onClick={() => handlePickIndustry(item.id)}
                        className={cx(
                          "flex min-h-11 w-full min-w-0 items-center gap-2.5 rounded-tile px-3 py-2 text-left ring-inset transition-shadow",
                          FOCUS_RING,
                          active
                            ? "bg-brand-50 font-semibold text-ink ring-[1.5px] ring-brand-ink"
                            : "bg-panel font-medium text-ink-2 ring-1 ring-line-strong hover:bg-panel-2 hover:text-ink",
                        )}
                      >
                        <DuoIcon name={item.icon as DuoIconName} className="size-[18px] shrink-0" />
                        <span className="min-w-0 flex-1 truncate text-[13px]">{item.name}</span>
                        <span
                          aria-hidden="true"
                          data-palette-swatch={item.palette}
                          className="inline-flex shrink-0 items-center"
                        >
                          <i className="size-3 rounded-full bg-(--swatch-brand) ring-1 ring-line" />
                        </span>
                        <Check
                          aria-hidden="true"
                          className={cx("size-4 shrink-0 text-brand-ink", !active && "opacity-0")}
                          strokeWidth={2.2}
                        />
                      </button>
                    </div>
                  );
                })}
              </div>
            </section>

            {/* 2. Màu và chữ (reuses AppearanceSections from renderer/src/theme/appearance-drawer.tsx) */}
            <section aria-labelledby={`${sectionId}-appearance`} className="flex flex-col gap-3 border-t border-line pt-5">
              <h3 id={`${sectionId}-appearance`} className="text-sm font-semibold text-ink">
                Màu và chữ
              </h3>
              <AppearanceSections
                active={open}
                panel={panel}
                theme={theme}
                appearance={appearance}
                showPreview={false}
              />
            </section>

            {/* 3. Sáng, tối, theo máy */}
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
                  onClick={handleReset}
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
