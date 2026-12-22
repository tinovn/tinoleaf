// Shared constants, badge styles, and choices for `nha-hang` (Nhà hàng).
import type { BadgeOption, Choice } from "@renderer/schema";

export const RESTAURANT_ZONES = [
  { value: "tang-tret", label: "Sảnh tầng trệt", note: "Không gian mở gần quầy pha chế" },
  { value: "san-vuon", label: "Khu sân vườn", note: "Thoáng mát ngoài trời" },
  { value: "phong-rieng", label: "Khu phòng riêng", note: "Phục vụ tiệc gia đình và tiếp khách" },
] as const;

export const DISH_CATEGORIES = [
  { value: "khai_vi", label: "Khai vị" },
  { value: "mon_chinh", label: "Món chính" },
  { value: "lau_nuong", label: "Lẩu và nướng" },
  { value: "trang_mieng", label: "Tráng miệng" },
  { value: "do_uong", label: "Thức uống" },
] as const;

export const RESERVATION_STATUS_BADGES: [BadgeOption, ...BadgeOption[]] = [
  { value: "cho_xac_nhan", label: "Chờ xác nhận", color: "warning" },
  { value: "da_giu_ban", label: "Đã giữ bàn", color: "info" },
  { value: "da_nhan_ban", label: "Đang dùng bữa", color: "info" },
  { value: "hoan_tat", label: "Đã hoàn tất", color: "success" },
  { value: "khong_den", label: "Khách không đến", color: "danger" },
  { value: "da_huy", label: "Đã huỷ", color: "neutral" },
];

export const TABLE_STATUS_BADGES: [BadgeOption, ...BadgeOption[]] = [
  { value: "trong", label: "Bàn trống", color: "success" },
  { value: "da_dat", label: "Đã có khách đặt", color: "warning" },
  { value: "dang_phuc_vu", label: "Đang phục vụ", color: "info" },
  { value: "can_don", label: "Cần dọn bàn", color: "danger" },
];

export const DISH_CATEGORY_BADGES: [BadgeOption, ...BadgeOption[]] = [
  { value: "khai_vi", label: "Khai vị", color: "info" },
  { value: "mon_chinh", label: "Món chính", color: "success" },
  { value: "lau_nuong", label: "Lẩu và nướng", color: "warning" },
  { value: "trang_mieng", label: "Tráng miệng", color: "neutral" },
  { value: "do_uong", label: "Thức uống", color: "info" },
];

export const BILL_STATUS_BADGES: [BadgeOption, ...BadgeOption[]] = [
  { value: "dang_mo", label: "Đang mở bàn", color: "info" },
  { value: "cho_thanh_toan", label: "Chờ thanh toán", color: "warning" },
  { value: "da_thanh_toan", label: "Đã thanh toán", color: "success" },
  { value: "da_huy", label: "Đã huỷ", color: "danger" },
];

export const INGREDIENT_STATUS_BADGES: [BadgeOption, ...BadgeOption[]] = [
  { value: "du_hang", label: "Đủ dùng", color: "success" },
  { value: "sap_het", label: "Sắp hết hàng", color: "warning" },
  { value: "het_hang", label: "Hết hàng", color: "danger" },
];

export const INGREDIENT_GROUP_BADGES: [BadgeOption, ...BadgeOption[]] = [
  { value: "thit_hai_san", label: "Thịt và hải sản", color: "danger" },
  { value: "rau_cu", label: "Rau củ tươi", color: "success" },
  { value: "gia_vi", label: "Gia vị và nước sốt", color: "warning" },
  { value: "do_kho", label: "Đồ khô và ngũ cốc", color: "neutral" },
  { value: "pha_che", label: "Nguyên liệu pha chế", color: "info" },
];

export const ZONE_CHOICES: Choice[] = RESTAURANT_ZONES.map((z) => ({ value: z.value, label: z.label }));
export const RESERVATION_STATUS_CHOICES: Choice[] = RESERVATION_STATUS_BADGES.map((b) => ({ value: b.value, label: b.label }));
export const TABLE_STATUS_CHOICES: Choice[] = TABLE_STATUS_BADGES.map((b) => ({ value: b.value, label: b.label }));
export const DISH_CATEGORY_CHOICES: Choice[] = DISH_CATEGORIES.map((c) => ({ value: c.value, label: c.label }));
export const BILL_STATUS_CHOICES: Choice[] = BILL_STATUS_BADGES.map((b) => ({ value: b.value, label: b.label }));
export const INGREDIENT_GROUP_CHOICES: Choice[] = INGREDIENT_GROUP_BADGES.map((b) => ({ value: b.value, label: b.label }));

export const SHIFT_CHOICES: Choice[] = [
  { value: "trua", label: "Ca trưa (10:30 - 14:30)" },
  { value: "toi", label: "Ca tối (17:00 - 22:00)" },
];

export const OCCASION_CHOICES: Choice[] = [
  { value: "thuong", label: "Bữa ăn thường" },
  { value: "gia_dinh", label: "Sum họp gia đình" },
  { value: "tiep_khach", label: "Tiếp khách đối tác" },
  { value: "sinh_nhat", label: "Tiệc sinh nhật" },
];

export const PAYMENT_METHOD_CHOICES: Choice[] = [
  { value: "chuyen_khoan", label: "Chuyển khoản ngân hàng" },
  { value: "the", label: "Thẻ thanh toán" },
  { value: "tien_mat", label: "Tiền mặt" },
];
