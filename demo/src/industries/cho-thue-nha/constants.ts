// Shared option lists and badge palettes for the `cho-thue-nha` (Cho thuê căn hộ) demo industry.
import type { BadgeOption, Choice, ContextOption } from "@renderer/schema";

export const RENTAL_ZONES: readonly ContextOption[] = [
  { value: "khu-trung-tam", label: "Khu vực trung tâm", note: "Quận 1, Quận 3, Bình Thạnh" },
  { value: "khu-phia-dong", label: "Khu vực phía Đông", note: "Thành phố Thủ Đức và Quận 7" },
] as const;

export const ZONE_BADGES: [BadgeOption, ...BadgeOption[]] = [
  { value: "khu-trung-tam", label: "Khu trung tâm", color: "info" },
  { value: "khu-phia-dong", label: "Khu phía Đông", color: "success" },
];

export const ZONE_CHOICES: Choice[] = RENTAL_ZONES.map((z) => ({ value: z.value, label: z.label }));

export const UNIT_TYPE_BADGES: [BadgeOption, ...BadgeOption[]] = [
  { value: "studio", label: "Căn hộ một gian", color: "info" },
  { value: "mot_phong_ngu", label: "Một phòng ngủ", color: "success" },
  { value: "hai_phong_ngu", label: "Hai phòng ngủ", color: "warning" },
  { value: "can_goc", label: "Căn góc ban công rộng", color: "neutral" },
];

export const UNIT_TYPE_CHOICES: Choice[] = UNIT_TYPE_BADGES.map((b) => ({
  value: b.value,
  label: b.label,
}));

export const UNIT_STATUS_BADGES: [BadgeOption, ...BadgeOption[]] = [
  { value: "dang_thue", label: "Đang cho thuê", color: "success" },
  { value: "con_trong", label: "Còn trống", color: "info" },
  { value: "bao_tri", label: "Đang bảo trì", color: "warning" },
];

export const UNIT_STATUS_CHOICES: Choice[] = UNIT_STATUS_BADGES.map((b) => ({
  value: b.value,
  label: b.label,
}));

export const LEASE_STATUS_BADGES: [BadgeOption, ...BadgeOption[]] = [
  { value: "dang_hieu_luc", label: "Đang hiệu lực", color: "success" },
  { value: "sap_het_han", label: "Sắp hết hạn", color: "warning" },
  { value: "da_gia_han", label: "Đã gia hạn", color: "info" },
  { value: "da_thanh_ly", label: "Đã thanh lý", color: "neutral" },
];

export const LEASE_STATUS_CHOICES: Choice[] = LEASE_STATUS_BADGES.map((b) => ({
  value: b.value,
  label: b.label,
}));

export const TENANT_STATUS_BADGES: [BadgeOption, ...BadgeOption[]] = [
  { value: "dang_luu_tru", label: "Đang lưu trú", color: "success" },
  { value: "sap_chuyen_vao", label: "Sắp chuyển vào", color: "info" },
  { value: "da_tra_phong", label: "Đã trả phòng", color: "neutral" },
];

export const TENANT_STATUS_CHOICES: Choice[] = TENANT_STATUS_BADGES.map((b) => ({
  value: b.value,
  label: b.label,
}));

export const INVOICE_STATUS_BADGES: [BadgeOption, ...BadgeOption[]] = [
  { value: "chua_thanh_toan", label: "Chưa thanh toán", color: "warning" },
  { value: "da_thanh_toan", label: "Đã thanh toán", color: "success" },
  { value: "qua_han", label: "Quá hạn", color: "danger" },
];

export const INVOICE_STATUS_CHOICES: Choice[] = INVOICE_STATUS_BADGES.map((b) => ({
  value: b.value,
  label: b.label,
}));

export const ELECTRICITY_UNIT_PRICE = 3_500;
export const WATER_UNIT_PRICE = 18_000;
