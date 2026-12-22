// Shared option lists and badge palettes for the `gara` (Gara ô tô) demo industry.
import type { BadgeOption, Choice, ContextOption } from "@renderer/schema";

export const GARAGE_WORKSHOPS: readonly ContextOption[] = [
  { value: "xuong-bac", label: "Xưởng dịch vụ khu Bắc", note: "Cầu nâng 1 đến 6 · Bảo dưỡng nhanh và máy gầm" },
  { value: "xuong-nam", label: "Xưởng dịch vụ khu Nam", note: "Cầu nâng 7 đến 12 · Điện lạnh và đồng sơn" },
] as const;

export const REPAIR_STATUS_BADGES: [BadgeOption, ...BadgeOption[]] = [
  { value: "tiep_nhan", label: "Mới tiếp nhận", color: "neutral" },
  { value: "chan_doan", label: "Đang chẩn đoán", color: "info" },
  { value: "dang_sua", label: "Đang sửa chữa", color: "warning" },
  { value: "cho_giao", label: "Chờ giao xe", color: "info" },
  { value: "da_ban_giao", label: "Đã bàn giao", color: "success" },
  { value: "da_huy", label: "Đã huỷ", color: "danger" },
];

export const REPAIR_STATUS_CHOICES: Choice[] = REPAIR_STATUS_BADGES.map((b) => ({
  value: b.value,
  label: b.label,
}));

export const SERVICE_GROUP_BADGES: [BadgeOption, ...BadgeOption[]] = [
  { value: "bao_duong", label: "Bảo dưỡng định kỳ", color: "info" },
  { value: "may_gam", label: "Sửa chữa máy gầm", color: "warning" },
  { value: "dien_lanh", label: "Điện và điều hoà", color: "success" },
  { value: "dong_son", label: "Đồng sơn thân vỏ", color: "neutral" },
];

export const SERVICE_GROUP_CHOICES: Choice[] = SERVICE_GROUP_BADGES.map((b) => ({
  value: b.value,
  label: b.label,
}));

export const FUEL_TYPE_BADGES: [BadgeOption, ...BadgeOption[]] = [
  { value: "xang", label: "Động cơ xăng", color: "info" },
  { value: "dau", label: "Động cơ dầu", color: "warning" },
  { value: "lai_dien", label: "Xe lai điện", color: "success" },
  { value: "dien", label: "Xe thuần điện", color: "neutral" },
];

export const FUEL_TYPE_CHOICES: Choice[] = FUEL_TYPE_BADGES.map((b) => ({
  value: b.value,
  label: b.label,
}));

export const PART_CATEGORY_BADGES: [BadgeOption, ...BadgeOption[]] = [
  { value: "dau_loc", label: "Dầu nhớt và lọc", color: "info" },
  { value: "he_thong_phanh", label: "Hệ thống phanh", color: "danger" },
  { value: "gam_treo", label: "Gầm và hệ treo", color: "warning" },
  { value: "dien_ac_quy", label: "Điện và ắc quy", color: "success" },
  { value: "lop_mam", label: "Lốp và cân bằng", color: "neutral" },
];

export const PART_CATEGORY_CHOICES: Choice[] = PART_CATEGORY_BADGES.map((b) => ({
  value: b.value,
  label: b.label,
}));

export const STOCK_STATUS_BADGES: [BadgeOption, ...BadgeOption[]] = [
  { value: "du_ton", label: "Đủ tồn kho", color: "success" },
  { value: "sap_het", label: "Sắp hết tồn", color: "warning" },
  { value: "het_hang", label: "Hết hàng", color: "danger" },
];

export const STOCK_STATUS_CHOICES: Choice[] = STOCK_STATUS_BADGES.map((b) => ({
  value: b.value,
  label: b.label,
}));

export const MECHANIC_LEVEL_BADGES: [BadgeOption, ...BadgeOption[]] = [
  { value: "to_truong", label: "Tổ trưởng kỹ thuật", color: "success" },
  { value: "tho_chinh", label: "Thợ sửa chữa chính", color: "info" },
  { value: "ky_thuat_vien", label: "Kỹ thuật viên", color: "neutral" },
];

export const MECHANIC_LEVEL_CHOICES: Choice[] = MECHANIC_LEVEL_BADGES.map((b) => ({
  value: b.value,
  label: b.label,
}));

export const BOOKING_STATUS_BADGES: [BadgeOption, ...BadgeOption[]] = [
  { value: "cho_tiep_nhan", label: "Chờ tiếp nhận", color: "warning" },
  { value: "da_xac_nhan", label: "Đã xác nhận", color: "info" },
  { value: "da_lap_phieu", label: "Đã lập phiếu sửa", color: "success" },
  { value: "da_huy", label: "Đã huỷ", color: "danger" },
];

export const BOOKING_STATUS_CHOICES: Choice[] = BOOKING_STATUS_BADGES.map((b) => ({
  value: b.value,
  label: b.label,
}));

export const BAY_OPTIONS: Choice[] = [
  { value: "Cầu nâng 1", label: "Cầu nâng 1" },
  { value: "Cầu nâng 2", label: "Cầu nâng 2" },
  { value: "Cầu nâng 3", label: "Cầu nâng 3" },
  { value: "Cầu nâng 4", label: "Cầu nâng 4" },
  { value: "Cầu nâng 5", label: "Cầu nâng 5" },
  { value: "Cầu nâng 6", label: "Cầu nâng 6" },
];

export function computeStockStatus(stockQty: number, minStock: number): string {
  if (stockQty <= 0) return "het_hang";
  if (stockQty <= minStock) return "sap_het";
  return "du_ton";
}
