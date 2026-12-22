// `/demo` landing page: industry selection grid built entirely with tino-ui components (ActionCard, PageGrid,
// DuoIcon, Button, Segmented, Tag). Palette accent bars use `syncPaletteSwatchSheet` (constructable CSSStyleSheet,
// zero inline `style=`, zero hex literals, strict CSP).
import { TinoleafLogo } from "@renderer/brand/tinoleaf-logo";
import { createRouterLink } from "@renderer/router-link";
import type { Router } from "@renderer/router";
import type { Palette, PanelInfo } from "@renderer/schema";
import { useTheme, type ThemeMode } from "@renderer/shell/use-theme";
import { clearAppearance } from "@renderer/theme/appearance";
import { clearPaletteSwatchSheet, syncPaletteSwatchSheet } from "@renderer/theme/palettes";
import {
  ActionCard,
  Button,
  DuoIcon,
  PageGrid,
  Segmented,
  Tag,
  TinoUIProvider,
  type DuoIconName,
} from "@tino/ui";
import { ArrowRight } from "lucide-react";
import { useEffect, useMemo } from "react";
import type { DemoIndustryCatalogEntry } from "../industries/catalog";

const PALETTE_VI_NAMES: Record<Palette, string> = {
  leaf: "Xanh lá",
  ocean: "Xanh biển",
  indigo: "Chàm",
  violet: "Tím",
  lotus: "Sen hồng",
  amber: "Hổ phách",
  teal: "Xanh cổ vịt",
  slate: "Xám đá",
};

const HUB_PANEL_STUB: PanelInfo = {
  id: "demo-hub",
  path: "/demo",
  brand: { name: "Tinoleaf" },
  locale: "vi",
  timezone: "Asia/Ho_Chi_Minh",
};

export interface DemoHubPageProps {
  readonly industries: readonly DemoIndustryCatalogEntry[];
  readonly router: Router;
}

export function DemoHubPage({ industries, router }: DemoHubPageProps) {
  const { theme, mode, setMode } = useTheme();
  const link = useMemo(() => createRouterLink(router), [router]);

  useEffect(() => {
    // Hub uses the clean neutral Tino green system tokens while syncing swatch variables for all 8 palettes.
    clearAppearance();
    syncPaletteSwatchSheet(HUB_PANEL_STUB, theme);
    return () => clearPaletteSwatchSheet();
  }, [theme]);

  return (
    <TinoUIProvider link={link} navigate={router.navigate}>
      <div className="min-h-dvh bg-bg text-ink">
        <header className="border-b border-line bg-panel">
          <div className="mx-auto flex max-w-[1280px] flex-wrap items-center justify-between gap-3 px-6 py-4 max-sm:px-4">
            <div className="flex items-center gap-3">
              <TinoleafLogo />
              <Tag>Bản dùng thử trình duyệt</Tag>
            </div>
            <Segmented<ThemeMode>
              value={mode}
              onChange={setMode}
              label="Chế độ giao diện"
              options={[
                ["light", "Sáng"],
                ["dark", "Tối"],
                ["system", "Theo máy"],
              ]}
            />
          </div>
        </header>

        <main className="mx-auto max-w-[1280px] px-6 py-8 max-sm:px-4 max-sm:py-6">
          <section className="mb-7 max-w-3xl">
            <h1 className="text-[28px] leading-tight font-[750] tracking-[-0.025em] text-ink max-sm:text-[22px]">
              Chọn ngành để trải nghiệm trang quản trị Tinoleaf
            </h1>
            <p className="mt-2 text-[15px] leading-relaxed text-ink-2">
              Chạy trực tiếp bộ hiển thị thật ngay trong trình duyệt mà không cần máy chủ phụ trợ. Bạn có thể tìm
              kiếm không dấu, lọc, sắp xếp, thêm, sửa, xoá bản ghi, đổi bộ màu giao diện và tải lại trang để về dữ
              liệu ban đầu.
            </p>
          </section>

          <PageGrid cols={3}>
            {industries.map((item) => (
              <ActionCard
                key={item.id}
                preview={
                  <div
                    data-palette-swatch={item.palette}
                    className="flex w-full items-center justify-between gap-3"
                  >
                    <span className="inline-flex items-center gap-2 font-medium text-ink">
                      <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-panel shadow-ctl">
                        <DuoIcon name={item.icon as DuoIconName} className="size-[18px]" />
                      </span>
                      <span className="text-xs font-semibold text-ink-2">
                        {PALETTE_VI_NAMES[item.palette]}
                      </span>
                    </span>
                    <span aria-hidden="true" className="flex items-center gap-1.5">
                      <i className="h-2.5 w-10 rounded-full bg-(--swatch-brand) ring-1 ring-line" />
                      <i className="h-2.5 w-5 rounded-full bg-(--swatch-chrome) ring-1 ring-line" />
                    </span>
                  </div>
                }
                title={item.name}
                description={item.description}
                action={
                  <Button
                    kind="primary"
                    size="sm"
                    href={`/demo/${item.id}`}
                    icon={<ArrowRight aria-hidden="true" className="size-4" strokeWidth={2} />}
                  >
                    {`Mở ngành ${item.name}`}
                  </Button>
                }
              />
            ))}
          </PageGrid>
        </main>
      </div>
    </TinoUIProvider>
  );
}
