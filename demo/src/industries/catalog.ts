// Central catalog of demo industries. Each entry loads its industry declaration on demand as a separate JS chunk.
// Industry workers A, B, and C only need to append their entries to `DEMO_INDUSTRIES` in table order.
import type { Corners, Icon, Palette, PanelFont, Slug } from "@renderer/schema";
import type { DemoIndustryDefinition } from "./types";

export interface DemoIndustryCardStat {
  readonly label: string;
  readonly value: string;
}

export interface DemoIndustryCardPreview {
  readonly nav?: readonly string[];
  readonly stats: readonly [DemoIndustryCardStat, DemoIndustryCardStat, DemoIndustryCardStat];
  readonly bars?: readonly number[];
}

export interface DemoIndustryCatalogEntry {
  readonly id: Slug;
  readonly name: string;
  /** Short sidebar brand name (<= 12 chars, e.g. `"Phòng khám"`). */
  readonly shortName?: string;
  readonly description: string;
  readonly icon: Icon;
  readonly palette: Palette;
  readonly font: PanelFont;
  readonly corners?: Corners;
  /** Optional miniature admin preview summary for the `/demo` landing card. */
  readonly preview?: DemoIndustryCardPreview;
  readonly load: () => Promise<{ readonly default: DemoIndustryDefinition }>;
}

/** All 12 planned demo panel IDs so global appearance overrides persist across every industry immediately. */
export const PLANNED_DEMO_PANEL_IDS: readonly Slug[] = [
  "phong-kham",
  "kinh-doanh",
  "dao-tao",
  "nha-hang",
  "khach-san",
  "phong-tap",
  "ban-hang",
  "kho-hang",
  "van-chuyen",
  "nhan-su",
  "cho-thue-nha",
  "gara",
] as const;

export const DEMO_INDUSTRIES: readonly DemoIndustryCatalogEntry[] = [
  {
    id: "phong-kham",
    name: "Phòng khám đa khoa",
    shortName: "Phòng khám",
    description: "Quản lý lịch hẹn theo khung giờ, hồ sơ bệnh nhân, bác sĩ chuyên khoa, danh mục dịch vụ và cấp phát đơn thuốc.",
    icon: "activity",
    palette: "teal",
    font: "nunito",
    corners: "round",
    load: () => import("./phong-kham/index.ts"),
  },
  {
    id: "kinh-doanh",
    name: "Kinh doanh và hợp đồng",
    shortName: "Kinh doanh",
    description: "Theo dõi phễu khách hàng doanh nghiệp, lập báo giá nhiều hạng mục, quản lý hiệu lực hợp đồng và thu hồi công nợ theo đợt.",
    icon: "coins",
    palette: "indigo",
    font: "plex",
    corners: "soft",
    load: () => import("./kinh-doanh/index.ts"),
  },
  {
    id: "nhan-su",
    name: "Nhân sự",
    description: "Quản lý hồ sơ nhân viên, cơ cấu phòng ban, chấm công, phê duyệt nghỉ phép, bảng lương thực lĩnh và tuyển dụng ứng viên.",
    icon: "users",
    palette: "violet",
    font: "nunito",
    corners: "soft",
    load: () => import("./nhan-su/index.ts"),
  },
  {
    id: "cho-thue-nha",
    name: "Cho thuê căn hộ",
    description: "Quản lý toà nhà, quỹ căn hộ, hợp đồng thuê theo kỳ hạn, khách lưu trú và đối soát hoá đơn tiền phòng điện nước hằng tháng.",
    icon: "key",
    palette: "teal",
    font: "source",
    corners: "soft",
    load: () => import("./cho-thue-nha/index.ts"),
  },
  {
    id: "gara",
    name: "Gara ô tô",
    description: "Điều phối phiếu sửa chữa theo cầu nâng, hồ sơ xe của khách, tồn kho phụ tùng, đội ngũ thợ kỹ thuật và lịch hẹn bảo dưỡng.",
    icon: "gear",
    palette: "amber",
    font: "plex",
    corners: "soft",
    load: () => import("./gara/index.ts"),
  },
];

export const ALL_DEMO_PANEL_IDS: readonly Slug[] = Array.from(
  new Set([...PLANNED_DEMO_PANEL_IDS, ...DEMO_INDUSTRIES.map((item) => item.id)]),
);

export function findCatalogIndustry(id: string): DemoIndustryCatalogEntry | undefined {
  return DEMO_INDUSTRIES.find((item) => item.id === id);
}
