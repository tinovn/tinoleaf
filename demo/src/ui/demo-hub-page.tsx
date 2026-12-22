// `/demo` landing page:
// - 3 columns at 1440 px, 2 columns at 820 px, 1 column at 390 px.
// - Whole card is clickable (`<Link>`), ending with "Mở →" in that industry's WCAG AA brand colour.
// - Top of each card renders a CSS miniature admin frame in that industry's own palette, font, and corner style:
//   topbar, left sidebar, 3 KPI tiles with real domain labels & numbers, and a 7-bar mini chart.
// - Zero inline `style=`, zero hex colour literals, strict CSP via constructable CSSStyleSheet.
import { brandTokens, toHex } from "@renderer/brand/brand-tokens";
import { chromeTokens } from "@renderer/brand/chrome-tokens";
import { TinoleafLogo } from "@renderer/brand/tinoleaf-logo";
import { createRouterLink } from "@renderer/router-link";
import type { Router } from "@renderer/router";
import type { PanelInfo } from "@renderer/schema";
import { useTheme, type Theme, type ThemeMode } from "@renderer/shell/use-theme";
import { clearAppearance } from "@renderer/theme/appearance";
import { PALETTES, clearPaletteSwatchSheet, syncPaletteSwatchSheet } from "@renderer/theme/palettes";
import {
  DuoIcon,
  FOCUS_RING,
  Segmented,
  Tag,
  TinoUIProvider,
  cx,
  useTinoLink,
  type DuoIconName,
} from "@tino/ui";
import { ArrowRight } from "lucide-react";
import { useEffect, useMemo } from "react";
import type { DemoIndustryCardPreview, DemoIndustryCatalogEntry } from "../industries/catalog";

const HUB_PANEL_STUB: PanelInfo = {
  id: "demo-hub",
  path: "/demo",
  brand: { name: "Tinoleaf" },
  locale: "vi",
  timezone: "Asia/Ho_Chi_Minh",
};

const COUNT_WORDS_VI: Readonly<Record<number, string>> = {
  1: "Một",
  2: "Hai",
  3: "Ba",
  4: "Bốn",
  5: "Năm",
  6: "Sáu",
  7: "Bảy",
  8: "Tám",
  9: "Chín",
  10: "Mười",
  11: "Mười một",
  12: "Mười hai",
  13: "Mười ba",
  14: "Mười bốn",
  15: "Mười lăm",
  16: "Mười sáu",
  17: "Mười bảy",
  18: "Mười tám",
  19: "Mười chín",
  20: "Hai mươi",
};

export function vietnameseIndustryCountWord(count: number): string {
  return COUNT_WORDS_VI[count] ?? String(count);
}

const DEFAULT_SHORT_NAMES: Readonly<Record<string, string>> = {
  "phong-kham": "Phòng khám",
  "kinh-doanh": "Kinh doanh",
  "dao-tao": "Đào tạo",
  "nha-hang": "Nhà hàng",
  "khach-san": "Khách sạn",
  "phong-tap": "Phòng tập",
  "ban-hang": "Bán hàng",
  "kho-hang": "Kho hàng",
  "van-chuyen": "Vận chuyển",
  "nhan-su": "Nhân sự",
  "cho-thue-nha": "Cho thuê",
  gara: "Gara",
};

/** Built-in domain previews for all 12 planned industries; overridden when an entry sets `entry.preview`. */
const DEFAULT_INDUSTRY_PREVIEWS: Readonly<Record<string, DemoIndustryCardPreview>> = {
  "phong-kham": {
    nav: ["Tổng quan", "Lịch hẹn", "Bệnh nhân", "Đơn thuốc"],
    stats: [
      { label: "Lịch hẹn kỳ", value: "39" },
      { label: "Doanh thu", value: "23,4 tr" },
      { label: "Đơn đã phát", value: "26" },
    ],
    bars: [2, 4, 3, 5, 4, 3, 5],
  },
  "kinh-doanh": {
    nav: ["Tổng quan", "Hợp đồng", "Báo giá", "Công nợ"],
    stats: [
      { label: "Ký mới", value: "684 tr" },
      { label: "Thực thu", value: "512 tr" },
      { label: "Tỉ lệ chốt", value: "29,2%" },
    ],
    bars: [3, 2, 4, 5, 3, 4, 5],
  },
  "dao-tao": {
    nav: ["Tổng quan", "Lớp học", "Học viên", "Học phí"],
    stats: [
      { label: "Lớp đang mở", value: "18" },
      { label: "Học viên", value: "264" },
      { label: "Thu học phí", value: "318 tr" },
    ],
    bars: [3, 4, 3, 5, 4, 5, 4],
  },
  "nha-hang": {
    nav: ["Tổng quan", "Đặt bàn", "Hoá đơn", "Thực đơn"],
    stats: [
      { label: "Bàn phục vụ", value: "42" },
      { label: "Doanh thu", value: "86,5 tr" },
      { label: "Đặt trước", value: "19" },
    ],
    bars: [2, 3, 5, 4, 5, 5, 4],
  },
  "khach-san": {
    nav: ["Tổng quan", "Đặt phòng", "Phòng", "Lưu trú"],
    stats: [
      { label: "Công suất", value: "72,5%" },
      { label: "Nhận phòng", value: "14" },
      { label: "Doanh thu", value: "245 tr" },
    ],
    bars: [4, 3, 4, 5, 5, 4, 5],
  },
  "phong-tap": {
    nav: ["Tổng quan", "Hội viên", "Gói tập", "Lớp tập"],
    stats: [
      { label: "Hội viên", value: "186" },
      { label: "Gia hạn kỳ", value: "34" },
      { label: "Phiếu thu", value: "142 tr" },
    ],
    bars: [2, 3, 4, 3, 5, 4, 5],
  },
  "ban-hang": {
    nav: ["Tổng quan", "Đơn hàng", "Sản phẩm", "Khách hàng"],
    stats: [
      { label: "Đơn trong kỳ", value: "84" },
      { label: "Doanh thu", value: "128 tr" },
      { label: " Hoàn tất", value: "91,4%" },
    ],
    bars: [3, 4, 3, 5, 4, 4, 5],
  },
  "kho-hang": {
    nav: ["Tổng quan", "Hàng hoá", "Phiếu nhập", "Phiếu xuất"],
    stats: [
      { label: "Mã tồn kho", value: "96" },
      { label: "Phiếu xuất", value: "48" },
      { label: "Sắp chạm ngưỡng", value: "9" },
    ],
    bars: [4, 3, 5, 3, 4, 5, 3],
  },
  "van-chuyen": {
    nav: ["Tổng quan", "Vận đơn", "Tài xế", "Thu hộ"],
    stats: [
      { label: "Vận đơn kỳ", value: "92" },
      { label: "Giao đúng hẹn", value: "94,6%" },
      { label: "Tiền thu hộ", value: "176 tr" },
    ],
    bars: [3, 5, 4, 4, 5, 3, 5],
  },
  "nhan-su": {
    nav: ["Tổng quan", "Nhân viên", "Chấm công", "Bảng lương"],
    stats: [
      { label: "Nhân sự", value: "74" },
      { label: "Đúng giờ", value: "96,2%" },
      { label: "Chờ duyệt", value: "7" },
    ],
    bars: [4, 5, 4, 5, 4, 5, 5],
  },
  "cho-thue-nha": {
    nav: ["Tổng quan", "Căn hộ", "Hợp đồng", "Hoá đơn"],
    stats: [
      { label: "Tỉ lệ lấp đầy", value: "88,0%" },
      { label: "Thu tháng", value: "362 tr" },
      { label: "Sắp hết hạn", value: "6" },
    ],
    bars: [4, 4, 5, 4, 5, 5, 5],
  },
  gara: {
    nav: ["Tổng quan", "Phiếu sửa", "Xe khách", "Phụ tùng"],
    stats: [
      { label: "Xe xuất xưởng", value: "38" },
      { label: "Đang sửa", value: "9" },
      { label: "Doanh thu", value: "194 tr" },
    ],
    bars: [2, 4, 3, 5, 4, 4, 5],
  },
};

const BAR_HEIGHT_CLASS: readonly string[] = ["h-1.5", "h-2.5", "h-3", "h-4", "h-5", "h-6"];

function barHeightClass(value: number, maxVal: number): string {
  const safeMax = maxVal > 0 ? maxVal : 1;
  const ratio = Math.max(0, Math.min(1, value / safeMax));
  const idx = Math.min(BAR_HEIGHT_CLASS.length - 1, Math.round(ratio * (BAR_HEIGHT_CLASS.length - 1)));
  return BAR_HEIGHT_CLASS[idx]!;
}

function resolvePreview(item: DemoIndustryCatalogEntry): DemoIndustryCardPreview {
  return (
    item.preview ??
    DEFAULT_INDUSTRY_PREVIEWS[item.id] ?? {
      nav: ["Tổng quan", "Danh sách", "Báo cáo", "Đối soát"],
      stats: [
        { label: "Trong kỳ", value: "48" },
        { label: "Hoàn tất", value: "92%" },
        { label: "Giá trị", value: "120 tr" },
      ],
      bars: [2, 3, 4, 3, 5, 4, 5],
    }
  );
}

const hubSheets = new WeakMap<Document, CSSStyleSheet>();

function canAdoptStyleSheets(doc: Document): boolean {
  const sheets = (doc as { adoptedStyleSheets?: unknown }).adoptedStyleSheets;
  return (
    typeof CSSStyleSheet !== "undefined" &&
    typeof CSSStyleSheet.prototype?.replaceSync === "function" &&
    sheets !== undefined &&
    sheets !== null &&
    typeof (sheets as { [Symbol.iterator]?: unknown })[Symbol.iterator] === "function"
  );
}

function syncHubCardPaletteSheet(theme: Theme, doc: Document = document): void {
  if (!canAdoptStyleSheets(doc)) return;
  const rules = PALETTES.map((p) => {
    const brandHex = toHex(p.swatchBrand);
    const bTokens = brandTokens(brandHex, theme);
    const brandInk = bTokens?.["--color-brand-ink"] ?? "var(--color-brand-ink)";
    const brandFill = bTokens?.["--color-brand-fill"] ?? "var(--color-brand-fill)";
    const brandSolid = bTokens?.["--color-brand"] ?? "var(--color-brand)";
    const brandSoft = bTokens?.["--color-brand-200"] ?? "var(--color-brand-200)";

    if (p.key === "leaf" || !p.chrome) {
      return `[data-demo-palette="${p.key}"] {
        --card-brand-ink: ${brandInk};
        --card-brand-fill: ${brandFill};
        --card-brand: ${brandSolid};
        --card-brand-soft: ${brandSoft};
        --card-chrome-bg: var(--color-frame-bg);
        --card-chrome-ink: var(--color-frame-ink);
        --card-chrome-muted: var(--color-frame-ink-3);
        --card-chrome-ctl: var(--color-frame-ctl);
        --card-chrome-cur: var(--color-brand-fill);
        --card-chrome-cur-fg: var(--color-on-brand);
        --card-chrome-div: var(--color-frame-div);
      }`;
    }

    const cTokens = chromeTokens(toHex(p.chrome), theme);
    return `[data-demo-palette="${p.key}"] {
      --card-brand-ink: ${brandInk};
      --card-brand-fill: ${brandFill};
      --card-brand: ${brandSolid};
      --card-brand-soft: ${brandSoft};
      --card-chrome-bg: ${cTokens?.["--color-frame-bg"] ?? "var(--color-frame-bg)"};
      --card-chrome-ink: ${cTokens?.["--color-frame-ink"] ?? "var(--color-frame-ink)"};
      --card-chrome-muted: ${cTokens?.["--color-frame-ink-3"] ?? "var(--color-frame-ink-3)"};
      --card-chrome-ctl: ${cTokens?.["--color-frame-ctl"] ?? "var(--color-frame-ctl)"};
      --card-chrome-cur: ${cTokens?.["--color-frame-cur-bg"] ?? "var(--color-frame-cur-bg)"};
      --card-chrome-cur-fg: ${cTokens?.["--color-frame-cur-fg"] ?? "var(--color-frame-cur-fg)"};
      --card-chrome-div: ${cTokens?.["--color-frame-div"] ?? "var(--color-frame-div)"};
    }`;
  });

  let sheet = hubSheets.get(doc);
  if (!sheet) {
    sheet = new CSSStyleSheet();
    hubSheets.set(doc, sheet);
  }
  sheet.replaceSync(rules.join("\n"));
  const current = [...doc.adoptedStyleSheets];
  if (!current.includes(sheet)) {
    doc.adoptedStyleSheets = [...current, sheet];
  }
}

function clearHubCardPaletteSheet(doc: Document = document): void {
  const sheet = hubSheets.get(doc);
  if (!sheet) return;
  if (canAdoptStyleSheets(doc)) {
    doc.adoptedStyleSheets = [...doc.adoptedStyleSheets].filter((item) => item !== sheet);
  }
  hubSheets.delete(doc);
}

function IndustryCardLink({ item }: { readonly item: DemoIndustryCatalogEntry }) {
  const { Link } = useTinoLink();
  const preview = resolvePreview(item);
  const shortBrand = item.shortName ?? DEFAULT_SHORT_NAMES[item.id] ?? item.name;
  const navItems = preview.nav ?? ["Tổng quan", "Danh sách", "Hồ sơ", "Báo cáo"];
  const bars = (preview.bars && preview.bars.length > 0 ? preview.bars : [45, 70, 55, 85, 65, 92]).slice(0, 8);
  const maxBar = Math.max(...bars, 1);

  return (
    <Link
      href={`/demo/${item.id}`}
      data-demo-palette={item.palette}
      data-font={item.font !== "inter" ? item.font : undefined}
      data-corner={item.corners === "soft" ? "soft" : undefined}
      className={cx(
        "group flex h-full min-w-0 flex-col rounded-card bg-panel p-4 font-sans no-underline shadow-card ring-1 ring-transparent transition-all hover:bg-panel-2 hover:ring-(--card-brand-ink)",
        FOCUS_RING,
      )}
    >
      {/* Miniature CSS admin frame in this industry's palette, font, and corner tokens */}
      <div
        aria-hidden="true"
        className="mb-4 flex overflow-hidden rounded-tile border border-line"
      >
        {/* Mini Sidebar */}
        <div className="flex w-[106px] shrink-0 flex-col gap-1 border-r border-(--card-chrome-div) bg-(--card-chrome-bg) p-2">
          <div className="mb-1 flex items-center gap-1">
            <span className="size-2.5 shrink-0 rounded-[3px] bg-(--card-brand-fill)" />
            <span data-mini-brand className="min-w-0 truncate text-[9.5px] leading-tight font-bold text-(--card-chrome-ink)">
              {shortBrand}
            </span>
          </div>
          {navItems.slice(0, 4).map((navLabel, idx) => (
            <div
              key={navLabel}
              data-mini-nav
              className={cx(
                "truncate rounded-[5px] px-1.5 py-0.5 text-[9px] leading-tight",
                idx === 0
                  ? "bg-(--card-chrome-cur) font-semibold text-(--card-chrome-cur-fg)"
                  : "font-medium text-(--card-chrome-muted)",
              )}
            >
              {navLabel}
            </div>
          ))}
        </div>

        {/* Mini Topbar + Canvas (top half chrome behind rounded-tl-xl, bottom half canvas so bottom-right corner never bleeds dark chrome) */}
        <div className="flex min-w-0 flex-1 flex-col bg-linear-to-b from-(--card-chrome-bg) from-50% to-canvas to-50%">
          <div className="flex h-6 items-center justify-between gap-2 px-2.5">
            <span className="h-3 w-20 rounded-full bg-(--card-chrome-ctl)" />
            <span className="size-3.5 rounded-full bg-(--card-brand-fill)" />
          </div>
          <div className="flex flex-1 flex-col gap-1.5 rounded-tl-xl rounded-br-tile bg-canvas p-2">
            {/* 3 KPI tiles with real domain labels & values */}
            <div className="grid grid-cols-3 gap-1.5">
              {preview.stats.map((st) => (
                <div key={st.label} className="min-w-0 rounded-[7px] bg-panel px-1.5 py-1 shadow-ctl">
                  <span data-mini-stat className="block truncate text-[8.5px] leading-tight text-ink-3">{st.label}</span>
                  <span data-mini-stat className="mt-0.5 block truncate text-[10.5px] leading-tight font-bold text-ink tabular-nums">
                    {st.value}
                  </span>
                </div>
              ))}
            </div>
            {/* Mini proportional bar chart */}
            <div className="rounded-[7px] bg-panel px-2 py-1.5 shadow-ctl">
              <div className="flex h-6 items-end gap-1">
                {bars.map((level, idx) => {
                  const isLast = idx === bars.length - 1;
                  return (
                    <span
                      key={idx}
                      className={cx(
                        "block flex-1 rounded-t-[3px]",
                        barHeightClass(level, maxBar),
                        isLast ? "bg-(--card-brand)" : "bg-(--card-brand-soft)",
                      )}
                    />
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Card Body */}
      <div className="flex min-w-0 flex-1 flex-col px-0.5">
        <div className="flex items-center gap-2.5">
          <span className="grid size-8 shrink-0 place-items-center rounded-tile bg-panel-2 text-(--card-brand-ink) ring-1 ring-line">
            <DuoIcon name={item.icon as DuoIconName} className="size-[18px]" />
          </span>
          <h2 className="min-w-0 truncate text-base leading-snug font-semibold tracking-[-0.01em] text-ink">
            {item.name}
          </h2>
        </div>
        <p data-card-desc className="mt-2 text-sm leading-relaxed text-ink-2">{item.description}</p>

        <span className="mt-auto inline-flex items-center gap-1.5 pt-3.5 text-sm font-semibold text-(--card-brand-ink)">
          <span>Mở</span>
          <ArrowRight
            aria-hidden="true"
            className="size-4 transition-transform group-hover:translate-x-0.5"
            strokeWidth={2.2}
          />
        </span>
      </div>
    </Link>
  );
}

export interface DemoHubPageProps {
  readonly industries: readonly DemoIndustryCatalogEntry[];
  readonly router: Router;
}

export function DemoHubPage({ industries, router }: DemoHubPageProps) {
  const { theme, mode, setMode } = useTheme();
  const link = useMemo(() => createRouterLink(router), [router]);

  useEffect(() => {
    clearAppearance();
    syncPaletteSwatchSheet(HUB_PANEL_STUB, theme);
    syncHubCardPaletteSheet(theme);
    return () => {
      clearPaletteSwatchSheet();
      clearHubCardPaletteSheet();
    };
  }, [theme]);

  const countWord = vietnameseIndustryCountWord(industries.length);

  return (
    <TinoUIProvider link={link} navigate={router.navigate}>
      <div className="min-h-dvh bg-bg text-ink">
        <header className="border-b border-line bg-panel">
          <div className="mx-auto flex max-w-[1360px] flex-wrap items-center justify-between gap-3 px-6 py-4 max-sm:px-4">
            <div className="flex items-center gap-3">
              <TinoleafLogo />
              <Tag>Bản dùng thử</Tag>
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

        <main className="mx-auto max-w-[1360px] px-6 py-8 max-sm:px-4 max-sm:py-6">
          <section className="mb-7 max-w-4xl">
            <h1 className="text-[28px] leading-tight font-[750] tracking-[-0.025em] text-ink max-sm:text-[22px]">
              Chọn ngành để trải nghiệm trang quản trị Tinoleaf
            </h1>
            <p className="mt-2 text-[15px] leading-relaxed text-balance text-ink-2">
              {`${countWord} ngành với dữ liệu mẫu, chạy ngay trong trình duyệt. Cứ thêm, sửa, xoá thoải mái; tải lại trang là về dữ liệu ban đầu.`}
            </p>
          </section>

          <div className="grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-3">
            {industries.map((item) => (
              <IndustryCardLink key={item.id} item={item} />
            ))}
          </div>
        </main>
      </div>
    </TinoUIProvider>
  );
}
