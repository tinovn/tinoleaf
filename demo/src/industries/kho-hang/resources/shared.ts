// Shared badge and choice constants for `kho-hang` (Kho hàng).
import type { BadgeOption, Choice } from "@renderer/schema";
import { WAREHOUSE_CATEGORIES, WAREHOUSE_SITES } from "../seed";

export const STOCK_STATUS_BADGES: [BadgeOption, ...BadgeOption[]] = [
  { value: "het_hang", label: "Hết tồn kho", color: "danger" },
  { value: "sap_het", label: "Dưới mức tối thiểu", color: "warning" },
  { value: "du_hang", label: "Đủ tồn kho", color: "success" },
  { value: "vuot_muc", label: "Vượt mức tối đa", color: "info" },
];

export const STOCK_STATUS_CHOICES: [Choice, ...Choice[]] = [
  { value: "het_hang", label: "Hết tồn kho" },
  { value: "sap_het", label: "Dưới mức tối thiểu" },
  { value: "du_hang", label: "Đủ tồn kho" },
  { value: "vuot_muc", label: "Vượt mức tối đa" },
];

export const CATEGORY_BADGES: [BadgeOption, ...BadgeOption[]] = [
  { value: "vat_tu_dien", label: "Vật tư điện công nghiệp", color: "info" },
  { value: "linh_kien_co_khi", label: "Linh kiện cơ khí", color: "neutral" },
  { value: "bao_bi_dong_goi", label: "Bao bì và đóng gói", color: "warning" },
  { value: "phu_kien_lap_rap", label: "Phụ kiện lắp ráp", color: "success" },
  { value: "thiet_bi_an_toan", label: "Thiết bị an toàn lao động", color: "danger" },
];

export const CATEGORY_CHOICES: [Choice, ...Choice[]] = [
  { value: WAREHOUSE_CATEGORIES[0].value, label: WAREHOUSE_CATEGORIES[0].label },
  ...WAREHOUSE_CATEGORIES.slice(1).map((c) => ({ value: c.value, label: c.label })),
];

export const WAREHOUSE_CHOICES: [Choice, ...Choice[]] = [
  { value: WAREHOUSE_SITES[0].value, label: WAREHOUSE_SITES[0].label },
  ...WAREHOUSE_SITES.slice(1).map((w) => ({ value: w.value, label: w.label })),
];

export const INBOUND_STATUS_BADGES: [BadgeOption, ...BadgeOption[]] = [
  { value: "nhap_nhap", label: "Bản nháp", color: "neutral" },
  { value: "cho_kiem_dem", label: "Chờ kiểm đếm", color: "warning" },
  { value: "da_nhap_kho", label: "Đã nhập kho", color: "success" },
  { value: "da_huy", label: "Đã huỷ", color: "danger" },
];

export const OUTBOUND_STATUS_BADGES: [BadgeOption, ...BadgeOption[]] = [
  { value: "cho_soan_hang", label: "Chờ soạn hàng", color: "warning" },
  { value: "dang_soan_hang", label: "Đang soạn hàng", color: "info" },
  { value: "da_xuat_kho", label: "Đã xuất kho", color: "success" },
  { value: "da_huy", label: "Đã huỷ", color: "danger" },
];

export const EXPORT_REASON_CHOICES: [Choice, ...Choice[]] = [
  { value: "xuat_ban", label: "Xuất giao đơn bán hàng" },
  { value: "chuyen_kho", label: "Điều chuyển kho nội bộ" },
  { value: "san_xuat", label: "Cấp phát cho sản xuất" },
  { value: "tra_ncc", label: "Xuất trả nhà cung cấp" },
];

export const STOCKTAKE_STATUS_BADGES: [BadgeOption, ...BadgeOption[]] = [
  { value: "dang_kiem_ke", label: "Đang kiểm kê", color: "info" },
  { value: "cho_duyet_chenh_lech", label: "Chờ duyệt chênh lệch", color: "warning" },
  { value: "da_can_bang", label: "Đã cân bằng tồn", color: "success" },
];

export const SUPPLIER_TIER_BADGES: [BadgeOption, ...BadgeOption[]] = [
  { value: "uu_tien", label: "Ưu tiên", color: "success" },
  { value: "tieu_chuan", label: "Tiêu chuẩn", color: "info" },
  { value: "can_theo_doi", label: "Cần theo dõi", color: "warning" },
];
