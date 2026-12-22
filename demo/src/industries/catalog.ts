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
    id: "ban-hang",
    name: "Cửa hàng bán lẻ",
    shortName: "Bán hàng",
    description: "Theo dõi đơn hàng tại quầy và trực tuyến, tồn sản phẩm, phân hạng khách hàng thân thiết và chương trình khuyến mãi.",
    icon: "tag",
    palette: "leaf",
    font: "inter",
    corners: "round",
    preview: {
      nav: ["Tổng quan", "Đơn hàng", "Sản phẩm", "Khách hàng"],
      stats: [
        { label: "Doanh thu ròng", value: "43,8 tr" },
        { label: "Đơn thành công", value: "35" },
        { label: "Dùng khuyến mãi", value: "35,0%" },
      ],
      bars: [42, 50, 76, 44, 62, 92],
    },
    load: () => import("./ban-hang/index.ts"),
  },
  {
    id: "kho-hang",
    name: "Kho hàng",
    shortName: "Kho hàng",
    description: "Kiểm soát tồn kho theo vị trí kệ, lập phiếu nhập xuất cập nhật tồn trực tiếp, kiểm kê chênh lệch và cảnh báo hàng sắp hết.",
    icon: "cube",
    palette: "slate",
    font: "plex",
    corners: "soft",
    preview: {
      nav: ["Tổng quan", "Hàng hoá", "Phiếu nhập", "Phiếu xuất"],
      stats: [
        { label: "Giá trị tồn kho", value: "1,1 tỷ" },
        { label: "Nhập kho 30 ngày", value: "257,2 tr" },
        { label: "Phiếu hoàn tất", value: "41" },
      ],
      bars: [88, 56, 52, 26, 72],
    },
    load: () => import("./kho-hang/index.ts"),
  },
  {
    id: "van-chuyen",
    name: "Vận chuyển",
    shortName: "Vận chuyển",
    description: "Điều phối vận đơn theo tuyến, quản lý đội tài xế và lịch bảo trì xe, cùng quy trình đối soát tiền thu hộ minh bạch.",
    icon: "send",
    palette: "ocean",
    font: "inter",
    corners: "soft",
    preview: {
      nav: ["Tổng quan", "Vận đơn", "Tài xế", "Đối soát thu hộ"],
      stats: [
        { label: "Vận đơn 30 ngày", value: "43" },
        { label: "Giao thành công", value: "86,0%" },
        { label: "Tổng cước phí", value: "57 tr" },
      ],
      bars: [48, 76, 62, 62, 62, 62, 62, 76, 94],
    },
    load: () => import("./van-chuyen/index.ts"),
  },
];

export const ALL_DEMO_PANEL_IDS: readonly Slug[] = Array.from(
  new Set([...PLANNED_DEMO_PANEL_IDS, ...DEMO_INDUSTRIES.map((item) => item.id)]),
);

export function findCatalogIndustry(id: string): DemoIndustryCatalogEntry | undefined {
  return DEMO_INDUSTRIES.find((item) => item.id === id);
}
