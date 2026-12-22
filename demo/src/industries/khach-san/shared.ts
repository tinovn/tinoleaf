// Shared constants, badge styles, and choices for `khach-san` (Khách sạn).
import type { BadgeOption, Choice } from "@renderer/schema";

export const HOTEL_BUILDINGS = [
  { value: "toa-bien", label: "Toà hướng biển", note: "Tầng 2 đến tầng 6, tầm nhìn vịnh" },
  { value: "toa-vuon", label: "Toà hướng vườn", note: "Không gian yên tĩnh quanh hồ bơi" },
] as const;

export const ROOM_TYPES = [
  { value: "tieu_chuan", label: "Phòng tiêu chuẩn", rateK: 1250, maxGuests: 2 },
  { value: "cao_cap", label: "Phòng cao cấp", rateK: 1850, maxGuests: 2 },
  { value: "gia_dinh", label: "Phòng gia đình", rateK: 2650, maxGuests: 4 },
  { value: "hang_sang", label: "Phòng hạng sang", rateK: 4200, maxGuests: 3 },
] as const;

export const ROOM_TYPE_BADGES: [BadgeOption, ...BadgeOption[]] = [
  { value: "tieu_chuan", label: "Phòng tiêu chuẩn", color: "neutral" },
  { value: "cao_cap", label: "Phòng cao cấp", color: "info" },
  { value: "gia_dinh", label: "Phòng gia đình", color: "success" },
  { value: "hang_sang", label: "Phòng hạng sang", color: "warning" },
];

export const BOOKING_STATUS_BADGES: [BadgeOption, ...BadgeOption[]] = [
  { value: "da_dat", label: "Đã xác nhận đặt", color: "warning" },
  { value: "dang_o", label: "Đang lưu trú", color: "info" },
  { value: "da_tra_phong", label: "Đã trả phòng", color: "success" },
  { value: "da_huy", label: "Đã huỷ", color: "danger" },
];

export const HOUSEKEEPING_STATUS_BADGES: [BadgeOption, ...BadgeOption[]] = [
  { value: "sach_se", label: "Đã dọn sạch", color: "success" },
  { value: "dang_don", label: "Đang dọn phòng", color: "info" },
  { value: "cho_don", label: "Chờ dọn phòng", color: "warning" },
  { value: "bao_tri", label: "Đang bảo trì", color: "danger" },
];

export const OCCUPANCY_STATUS_BADGES: [BadgeOption, ...BadgeOption[]] = [
  { value: "trong", label: "Phòng trống", color: "success" },
  { value: "co_khach", label: "Đang có khách", color: "info" },
  { value: "giu_cho", label: "Đã giữ chỗ", color: "warning" },
];

export const LOYALTY_TIER_BADGES: [BadgeOption, ...BadgeOption[]] = [
  { value: "moi", label: "Khách mới", color: "neutral" },
  { value: "than_thiet", label: "Thân thiết", color: "info" },
  { value: "bac", label: "Hạng Bạc", color: "success" },
  { value: "vang", label: "Hạng Vàng", color: "warning" },
];

export const EXTRA_SERVICE_CATEGORY_BADGES: [BadgeOption, ...BadgeOption[]] = [
  { value: "am_thuc", label: "Ăn uống tại phòng", color: "warning" },
  { value: "giat_ui", label: "Giặt ủi nhanh", color: "info" },
  { value: "dua_don", label: "Xe đưa đón sân bay", color: "success" },
  { value: "thu_gian", label: "Chăm sóc thư giãn", color: "neutral" },
  { value: "tham_quan", label: "Đặt vé tham quan", color: "info" },
];

export const EXTRA_SERVICE_STATUS_BADGES: [BadgeOption, ...BadgeOption[]] = [
  { value: "cho_phuc_vu", label: "Chờ phục vụ", color: "warning" },
  { value: "da_phuc_vu", label: "Đã phục vụ", color: "info" },
  { value: "da_tinh_vao_phong", label: "Đã cộng vào phòng", color: "success" },
];

export const CLEANING_TASK_STATUS_BADGES: [BadgeOption, ...BadgeOption[]] = [
  { value: "cho_don", label: "Chờ dọn", color: "warning" },
  { value: "dang_don", label: "Đang thực hiện", color: "info" },
  { value: "cho_kiem_tra", label: "Chờ giám sát duyệt", color: "info" },
  { value: "hoan_tat", label: "Đã đạt chuẩn", color: "success" },
];

export const BUILDING_CHOICES: Choice[] = HOTEL_BUILDINGS.map((b) => ({ value: b.value, label: b.label }));
export const ROOM_TYPE_CHOICES: Choice[] = ROOM_TYPES.map((r) => ({ value: r.value, label: r.label }));
export const BOOKING_STATUS_CHOICES: Choice[] = BOOKING_STATUS_BADGES.map((b) => ({ value: b.value, label: b.label }));
export const HOUSEKEEPING_STATUS_CHOICES: Choice[] = HOUSEKEEPING_STATUS_BADGES.map((b) => ({ value: b.value, label: b.label }));
export const OCCUPANCY_STATUS_CHOICES: Choice[] = OCCUPANCY_STATUS_BADGES.map((b) => ({ value: b.value, label: b.label }));
export const LOYALTY_TIER_CHOICES: Choice[] = LOYALTY_TIER_BADGES.map((b) => ({ value: b.value, label: b.label }));
export const EXTRA_SERVICE_CATEGORY_CHOICES: Choice[] = EXTRA_SERVICE_CATEGORY_BADGES.map((b) => ({ value: b.value, label: b.label }));
export const EXTRA_SERVICE_STATUS_CHOICES: Choice[] = EXTRA_SERVICE_STATUS_BADGES.map((b) => ({ value: b.value, label: b.label }));
export const CLEANING_TASK_STATUS_CHOICES: Choice[] = CLEANING_TASK_STATUS_BADGES.map((b) => ({ value: b.value, label: b.label }));

export const BOOKING_SOURCE_CHOICES: Choice[] = [
  { value: "truc_tiep", label: "Trực tiếp tại quầy lễ tân" },
  { value: "dien_thoai", label: "Tổng đài đặt phòng" },
  { value: "trang_chu", label: "Đặt qua trang chủ" },
  { value: "doi_tac", label: "Đối tác lữ hành" },
];

export const CLEANING_TYPE_CHOICES: Choice[] = [
  { value: "don_tra_phong", label: "Dọn sâu sau khi trả phòng" },
  { value: "don_hang_ngay", label: "Dọn phòng hằng ngày" },
  { value: "chuan_bi_khach_den", label: "Chuẩn bị đón khách sắp nhận" },
  { value: "kiem_tra_ky_thuat", label: "Kiểm tra thiết bị định kỳ" },
];
