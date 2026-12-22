// Shared badge and choice constants for `ban-hang` (Cửa hàng bán lẻ).
import type { BadgeOption, Choice } from "@renderer/schema";

export const ORDER_STATUS_BADGES: [BadgeOption, ...BadgeOption[]] = [
  { value: "cho_xac_nhan", label: "Chờ xác nhận", color: "warning" },
  { value: "dang_dong_goi", label: "Đang đóng gói", color: "info" },
  { value: "dang_giao", label: "Đang giao hàng", color: "info" },
  { value: "hoan_tat", label: "Hoàn tất", color: "success" },
  { value: "da_huy", label: "Đã huỷ", color: "danger" },
  { value: "hoan_tien", label: "Đã hoàn tiền", color: "neutral" },
];

export const ORDER_STATUS_CHOICES: [Choice, ...Choice[]] = [
  { value: "cho_xac_nhan", label: "Chờ xác nhận" },
  { value: "dang_dong_goi", label: "Đang đóng gói" },
  { value: "dang_giao", label: "Đang giao hàng" },
  { value: "hoan_tat", label: "Hoàn tất" },
  { value: "da_huy", label: "Đã huỷ" },
  { value: "hoan_tien", label: "Đã hoàn tiền" },
];

export const CHANNEL_BADGES: [BadgeOption, ...BadgeOption[]] = [
  { value: "tai_quay", label: "Tại quầy", color: "success" },
  { value: "truc_tuyen", label: "Trực tuyến", color: "info" },
  { value: "dien_thoai", label: "Qua điện thoại", color: "neutral" },
];

export const CHANNEL_CHOICES: [Choice, ...Choice[]] = [
  { value: "tai_quay", label: "Tại quầy" },
  { value: "truc_tuyen", label: "Trực tuyến" },
  { value: "dien_thoai", label: "Qua điện thoại" },
];

export const PAYMENT_METHOD_CHOICES: [Choice, ...Choice[]] = [
  { value: "tien_mat", label: "Tiền mặt" },
  { value: "chuyen_khoan", label: "Chuyển khoản ngân hàng" },
  { value: "the_ngan_hang", label: "Thẻ ngân hàng" },
  { value: "vi_dien_tu", label: "Ví điện tử" },
];

export const PAYMENT_STATUS_BADGES: [BadgeOption, ...BadgeOption[]] = [
  { value: "da_thu", label: "Đã thu tiền", color: "success" },
  { value: "chua_thu", label: "Chưa thu tiền", color: "warning" },
  { value: "da_hoan_tien", label: "Đã hoàn tiền", color: "neutral" },
];

export const PAYMENT_STATUS_CHOICES: [Choice, ...Choice[]] = [
  { value: "da_thu", label: "Đã thu tiền" },
  { value: "chua_thu", label: "Chưa thu tiền" },
  { value: "da_hoan_tien", label: "Đã hoàn tiền" },
];

export const PRODUCT_STATUS_BADGES: [BadgeOption, ...BadgeOption[]] = [
  { value: "dang_ban", label: "Đang bán", color: "success" },
  { value: "sap_het", label: "Sắp hết hàng", color: "warning" },
  { value: "ngung_ban", label: "Ngừng kinh doanh", color: "neutral" },
];

export const CUSTOMER_TIER_BADGES: [BadgeOption, ...BadgeOption[]] = [
  { value: "dong", label: "Hạng Đồng", color: "neutral" },
  { value: "bac", label: "Hạng Bạc", color: "info" },
  { value: "vang", label: "Hạng Vàng", color: "warning" },
  { value: "kim_cuong", label: "Hạng Kim cương", color: "success" },
];

export const PROMO_STATUS_BADGES: [BadgeOption, ...BadgeOption[]] = [
  { value: "dang_chay", label: "Đang diễn ra", color: "success" },
  { value: "sap_dien_ra", label: "Sắp diễn ra", color: "info" },
  { value: "tam_dung", label: "Tạm dừng", color: "warning" },
  { value: "da_ket_thuc", label: "Đã kết thúc", color: "neutral" },
];
