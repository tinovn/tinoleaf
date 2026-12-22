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
  {
    id: "dao-tao",
    name: "Trung tâm đào tạo",
    shortName: "Đào tạo",
    description: "Điều phối lớp học theo khoá, quản lý hồ sơ học viên, phân công giáo viên, theo dõi công nợ học phí và điểm danh từng buổi.",
    icon: "blocks",
    palette: "ocean",
    font: "nunito",
    corners: "round",
    preview: {
      nav: ["Tổng quan", "Lịch dạy hôm nay", "Lớp học", "Học viên", "Học phí"],
      stats: [
        { label: "Học phí thực thu", value: "238 tr" },
        { label: "Phiếu đã lập", value: "35" },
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
    description: "Điều phối đặt bàn theo ca trưa tối, theo dõi sơ đồ bàn phục vụ, thực đơn món ăn, hoá đơn thanh toán và tồn kho nguyên liệu bếp.",
    icon: "crown",
    palette: "lotus",
    font: "source",
    corners: "round",
    preview: {
      nav: ["Tổng quan", "Ca phục vụ", "Đặt bàn", "Bàn", "Hoá đơn"],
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
    description: "Điều hành đặt phòng theo ngày nhận trả, quản lý quỹ phòng và hạng phòng, hồ sơ khách lưu trú, dịch vụ phát sinh và buồng phòng.",
    icon: "key",
    palette: "amber",
    font: "source",
    corners: "soft",
    preview: {
      nav: ["Tổng quan", "Nhận, trả phòng", "Đặt phòng", "Phòng", "Dọn phòng"],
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
    description: "Quản lý thẻ hội viên theo hạn gói tập, danh mục gói tập, lịch lớp tập nhóm, huấn luyện viên cá nhân và phiếu thu gia hạn.",
    icon: "bolt",
    palette: "violet",
    font: "inter",
    corners: "round",
    preview: {
      nav: ["Tổng quan", "Sắp hết hạn", "Hội viên", "Gói tập", "Phiếu thu"],
      stats: [
        { label: "Doanh thu", value: "152,6 tr" },
        { label: "Phiếu thu", value: "32" },
        { label: "Tỉ lệ gia hạn", value: "34,4%" },
      ],
      bars: [56, 36, 86, 52, 28],
    },
    load: () => import("./phong-tap/index.ts"),
  },
  {
    id: "nhan-su",
    name: "Nhân sự",
    shortName: "Nhân sự",
    description: "Quản lý hồ sơ nhân viên, cơ cấu phòng ban, chấm công, phê duyệt nghỉ phép, bảng lương thực lĩnh và tuyển dụng ứng viên.",
    icon: "users",
    palette: "violet",
    font: "nunito",
    corners: "soft",
    preview: {
      nav: ["Tổng quan", "Việc cần duyệt", "Nhân viên", "Bảng lương"],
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
    description: "Quản lý toà nhà, quỹ căn hộ, hợp đồng thuê theo kỳ hạn, khách lưu trú và đối soát hoá đơn tiền phòng điện nước hằng tháng.",
    icon: "key",
    palette: "teal",
    font: "source",
    corners: "soft",
    preview: {
      nav: ["Tổng quan", "Hợp đồng đến hạn", "Căn hộ", "Hoá đơn tháng"],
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
    description: "Điều phối phiếu sửa chữa theo cầu nâng, hồ sơ xe của khách, tồn kho phụ tùng, đội ngũ thợ kỹ thuật và lịch hẹn bảo dưỡng.",
    icon: "gear",
    palette: "amber",
    font: "plex",
    corners: "soft",
    preview: {
      nav: ["Tổng quan", "Xe đang sửa", "Phiếu sửa chữa", "Phụ tùng"],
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
