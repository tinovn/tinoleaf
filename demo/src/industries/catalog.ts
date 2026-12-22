// Central catalog of demo industries. Each entry loads its industry declaration on demand as a separate JS chunk.
// Ordered according to the canonical 12-industry specification table.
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
    description:
      "Quản lý lịch hẹn theo giờ, hồ sơ bệnh nhân, bác sĩ, danh mục dịch vụ và đơn thuốc.",
    icon: "activity",
    palette: "teal",
    font: "nunito",
    corners: "round",
    preview: {
      nav: ["Tổng quan", "Lễ tân", "Lịch hẹn", "Đơn thuốc"],
      stats: [
        { label: "Lịch hẹn kỳ", value: "39" },
        { label: "Doanh thu", value: "19,2 tr" },
        { label: "Giữ lịch", value: "92,3%" },
      ],
      bars: [48, 72, 58, 84, 66, 74, 88],
    },
    load: () => import("./phong-kham/index.ts"),
  },
  {
    id: "kinh-doanh",
    name: "Kinh doanh và hợp đồng",
    shortName: "Kinh doanh",
    description:
      "Theo dõi khách tiềm năng, lập báo giá nhiều hạng mục, quản lý hợp đồng và thu công nợ.",
    icon: "coins",
    palette: "indigo",
    font: "plex",
    corners: "soft",
    preview: {
      nav: ["Tổng quan", "Hợp đồng", "Báo giá", "Công nợ"],
      stats: [
        { label: "Ký mới", value: "906,5 tr" },
        { label: "Thực thu", value: "407,5 tr" },
        { label: "Báo giá kỳ", value: "21" },
      ],
      bars: [52, 44, 68, 82, 60, 90],
    },
    load: () => import("./kinh-doanh/index.ts"),
  },
  {
    id: "dao-tao",
    name: "Trung tâm đào tạo",
    shortName: "Đào tạo",
    description:
      "Điều phối lớp học theo khoá, hồ sơ học viên, lịch giáo viên, thu học phí và điểm danh.",
    icon: "blocks",
    palette: "ocean",
    font: "nunito",
    corners: "round",
    preview: {
      nav: ["Tổng quan", "Lớp học", "Học viên", "Học phí"],
      stats: [
        { label: "Thực thu", value: "238 tr" },
        { label: "Phiếu lập", value: "35" },
        { label: "Chuyên cần", value: "80,9%" },
      ],
      bars: [68, 42, 52, 68, 40],
    },
    load: () => import("./dao-tao/index.ts"),
  },
  {
    id: "nha-hang",
    name: "Nhà hàng",
    shortName: "Nhà hàng",
    description:
      "Nhận đặt bàn theo ca, theo dõi sơ đồ bàn, thực đơn món ăn, hoá đơn và nguyên liệu bếp.",
    icon: "crown",
    palette: "lotus",
    font: "source",
    corners: "round",
    preview: {
      nav: ["Tổng quan", "Ca trực", "Đặt bàn", "Hoá đơn"],
      stats: [
        { label: "Doanh thu", value: "77,8 tr" },
        { label: "Lượt khách", value: "157" },
        { label: "Hoá đơn", value: "33" },
      ],
      bars: [44, 58, 64, 52, 76, 48],
    },
    load: () => import("./nha-hang/index.ts"),
  },
  {
    id: "khach-san",
    name: "Khách sạn",
    shortName: "Khách sạn",
    description:
      "Quản lý đặt phòng theo ngày nhận trả, quỹ phòng, khách lưu trú và lịch dọn buồng phòng.",
    icon: "key",
    palette: "amber",
    font: "source",
    corners: "soft",
    preview: {
      nav: ["Tổng quan", "Đặt phòng", "Quỹ phòng", "Dọn phòng"],
      stats: [
        { label: "Doanh thu", value: "429,9 tr" },
        { label: "Đêm phòng", value: "192" },
        { label: "Công suất", value: "64,0%" },
      ],
      bars: [46, 52, 48, 64, 58, 86],
    },
    load: () => import("./khach-san/index.ts"),
  },
  {
    id: "phong-tap",
    name: "Phòng tập",
    shortName: "Phòng tập",
    description:
      "Theo dõi thẻ hội viên theo hạn gói tập, lịch lớp nhóm, huấn luyện viên và phiếu thu.",
    icon: "bolt",
    palette: "violet",
    font: "inter",
    corners: "round",
    preview: {
      nav: ["Tổng quan", "Hội viên", "Gói tập", "Phiếu thu"],
      stats: [
        { label: "Doanh thu", value: "152,6 tr" },
        { label: "Phiếu thu", value: "32" },
        { label: "Gia hạn", value: "34,4%" },
      ],
      bars: [56, 36, 86, 52, 28],
    },
    load: () => import("./phong-tap/index.ts"),
  },
  {
    id: "ban-hang",
    name: "Cửa hàng bán lẻ",
    shortName: "Bán hàng",
    description:
      "Quản lý đơn hàng tại quầy và trực tuyến, tồn sản phẩm, khách thân thiết và khuyến mãi.",
    icon: "tag",
    palette: "leaf",
    font: "inter",
    corners: "round",
    preview: {
      nav: ["Tổng quan", "Đơn hàng", "Sản phẩm", "Khách hàng"],
      stats: [
        { label: "Doanh thu", value: "43,8 tr" },
        { label: "Đơn xong", value: "35" },
        { label: "Khuyến mãi", value: "35,0%" },
      ],
      bars: [42, 50, 76, 44, 62, 92],
    },
    load: () => import("./ban-hang/index.ts"),
  },
  {
    id: "kho-hang",
    name: "Kho hàng",
    shortName: "Kho hàng",
    description:
      "Theo dõi tồn kho theo kệ, lập phiếu nhập xuất, kiểm kê chênh lệch và cảnh báo sắp hết.",
    icon: "cube",
    palette: "slate",
    font: "plex",
    corners: "soft",
    preview: {
      nav: ["Tổng quan", "Hàng hoá", "Phiếu nhập", "Phiếu xuất"],
      stats: [
        { label: "Giá trị tồn", value: "1,1 tỷ" },
        { label: "Nhập kho", value: "257,2 tr" },
        { label: "Phiếu xong", value: "41" },
      ],
      bars: [88, 56, 52, 26, 72],
    },
    load: () => import("./kho-hang/index.ts"),
  },
  {
    id: "van-chuyen",
    name: "Vận chuyển",
    shortName: "Vận chuyển",
    description:
      "Điều phối vận đơn theo tuyến, quản lý đội tài xế, bảo trì xe và đối soát tiền thu hộ.",
    icon: "send",
    palette: "ocean",
    font: "inter",
    corners: "soft",
    preview: {
      nav: ["Tổng quan", "Vận đơn", "Tài xế", "Thu hộ"],
      stats: [
        { label: "Vận đơn", value: "43" },
        { label: "Giao xong", value: "86,0%" },
        { label: "Cước phí", value: "57 tr" },
      ],
      bars: [48, 76, 62, 54, 68, 76, 94],
    },
    load: () => import("./van-chuyen/index.ts"),
  },
  {
    id: "nhan-su",
    name: "Nhân sự",
    shortName: "Nhân sự",
    description:
      "Quản lý hồ sơ nhân viên, phòng ban, chấm công, duyệt nghỉ phép, bảng lương và ứng viên.",
    icon: "users",
    palette: "violet",
    font: "nunito",
    corners: "soft",
    preview: {
      nav: ["Tổng quan", "Nhân viên", "Chấm công", "Bảng lương"],
      stats: [
        { label: "Chấm công", value: "2.199 lượt" },
        { label: "Đúng giờ", value: "95,9%" },
        { label: "Quỹ lương", value: "1,7 tỷ" },
      ],
      bars: [95, 78, 56, 44, 30],
    },
    load: () => import("./nhan-su/index.ts"),
  },
  {
    id: "cho-thue-nha",
    name: "Cho thuê căn hộ",
    shortName: "Cho thuê",
    description:
      "Quản lý toà nhà, quỹ căn hộ, hợp đồng thuê, khách lưu trú và hoá đơn điện nước tháng.",
    icon: "key",
    palette: "teal",
    font: "source",
    corners: "soft",
    preview: {
      nav: ["Tổng quan", "Căn hộ", "Hợp đồng", "Hoá đơn"],
      stats: [
        { label: "Lấp đầy", value: "80,0%" },
        { label: "Đã thu kỳ", value: "494,2 tr" },
        { label: "Hoá đơn", value: "40 phiếu" },
      ],
      bars: [68, 84, 72, 92, 64, 78],
    },
    load: () => import("./cho-thue-nha/index.ts"),
  },
  {
    id: "gara",
    name: "Gara ô tô",
    shortName: "Gara",
    description:
      "Điều phối phiếu sửa chữa theo cầu nâng, hồ sơ xe, phụ tùng, thợ kỹ thuật và bảo dưỡng.",
    icon: "gear",
    palette: "amber",
    font: "plex",
    corners: "soft",
    preview: {
      nav: ["Tổng quan", "Đang sửa", "Phiếu sửa", "Phụ tùng"],
      stats: [
        { label: "Doanh thu", value: "60,9 tr" },
        { label: "Bàn giao", value: "25 phiếu" },
        { label: "Tiếp nhận", value: "35 lượt" },
      ],
      bars: [34, 92, 36, 84],
    },
    load: () => import("./gara/index.ts"),
  },
];

export const ALL_DEMO_PANEL_IDS: readonly Slug[] = Array.from(
  new Set([...PLANNED_DEMO_PANEL_IDS, ...DEMO_INDUSTRIES.map((item) => item.id)]),
);

export function findCatalogIndustry(id: string): DemoIndustryCatalogEntry | undefined {
  return DEMO_INDUSTRIES.find((item) => item.id === id);
}
