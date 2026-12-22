// Shared constants, badge styles, and choices for `phong-tap` (Phòng tập).
import type { BadgeOption, Choice } from "@renderer/schema";

export const GYM_CLUBS = [
  { value: "clb-q1", label: "Câu lạc bộ Quận 1", note: "Khu tập máy và phòng Yoga trung tâm" },
  { value: "clb-q7", label: "Câu lạc bộ Quận 7", note: "Khu thể lực chức năng và phòng Pilates" },
] as const;

export const PLAN_CATEGORIES = [
  { value: "tu_tap", label: "Tự tập toàn khu" },
  { value: "lop_nhom", label: "Lớp tập nhóm" },
  { value: "kem_rieng", label: "Kèm riêng một kèm một" },
  { value: "toan_dien", label: "Toàn diện cả phòng máy và lớp" },
] as const;

export const PLAN_CATEGORY_BADGES: [BadgeOption, ...BadgeOption[]] = [
  { value: "tu_tap", label: "Tự tập toàn khu", color: "neutral" },
  { value: "lop_nhom", label: "Lớp tập nhóm", color: "info" },
  { value: "kem_rieng", label: "Kèm riêng một kèm một", color: "warning" },
  { value: "toan_dien", label: "Toàn diện", color: "success" },
];

export const MEMBER_STATUS_BADGES: [BadgeOption, ...BadgeOption[]] = [
  { value: "dang_hoat_dong", label: "Đang hoạt động", color: "success" },
  { value: "sap_het_han", label: "Sắp hết hạn", color: "warning" },
  { value: "tam_bao_luu", label: "Tạm bảo lưu", color: "info" },
  { value: "da_het_han", label: "Đã hết hạn", color: "danger" },
];

export const DISCIPLINE_BADGES: [BadgeOption, ...BadgeOption[]] = [
  { value: "yoga", label: "Yoga phục hồi", color: "info" },
  { value: "pilates", label: "Pilates tăng cường", color: "success" },
  { value: "nhip_tim", label: "Sức bền tim mạch", color: "warning" },
  { value: "suc_manh", label: "Tăng cường sức mạnh", color: "danger" },
  { value: "vo_thuat", label: "Võ thuật thể lực", color: "neutral" },
];

export const CLASS_BOOKING_STATUS_BADGES: [BadgeOption, ...BadgeOption[]] = [
  { value: "mo_dang_ky", label: "Đang mở đăng ký", color: "success" },
  { value: "da_day", label: "Đã đủ chỗ", color: "warning" },
  { value: "tam_hoan", label: "Tạm hoãn", color: "danger" },
];

export const RECEIPT_TYPE_BADGES: [BadgeOption, ...BadgeOption[]] = [
  { value: "dang_ky_moi", label: "Đăng ký mới", color: "info" },
  { value: "gia_han", label: "Gia hạn gói tập", color: "success" },
  { value: "goi_kem_rieng", label: "Gói kèm riêng", color: "warning" },
  { value: "phu_kien", label: "Phụ kiện tập luyện", color: "neutral" },
];

export const RECEIPT_STATUS_BADGES: [BadgeOption, ...BadgeOption[]] = [
  { value: "da_thu", label: "Đã thu tiền", color: "success" },
  { value: "cho_xac_nhan", label: "Chờ xác nhận", color: "warning" },
  { value: "da_hoan", label: "Đã hoàn tiền", color: "danger" },
];

export const PLAN_CATEGORY_CHOICES: Choice[] = PLAN_CATEGORIES.map((c) => ({ value: c.value, label: c.label }));
export const MEMBER_STATUS_CHOICES: Choice[] = MEMBER_STATUS_BADGES.map((b) => ({ value: b.value, label: b.label }));
export const DISCIPLINE_CHOICES: Choice[] = DISCIPLINE_BADGES.map((b) => ({ value: b.value, label: b.label }));
export const CLASS_BOOKING_STATUS_CHOICES: Choice[] = CLASS_BOOKING_STATUS_BADGES.map((b) => ({ value: b.value, label: b.label }));
export const RECEIPT_TYPE_CHOICES: Choice[] = RECEIPT_TYPE_BADGES.map((b) => ({ value: b.value, label: b.label }));
export const RECEIPT_STATUS_CHOICES: Choice[] = RECEIPT_STATUS_BADGES.map((b) => ({ value: b.value, label: b.label }));

export const GOAL_CHOICES: Choice[] = [
  { value: "tang_co", label: "Tăng cơ săn chắc" },
  { value: "giam_mo", label: "Giảm mỡ bền vững" },
  { value: "suc_ben", label: "Cải thiện sức bền tim mạch" },
  { value: "deo_dai", label: "Phục hồi và tăng độ dẻo dai" },
];

export const PAYMENT_METHOD_CHOICES: Choice[] = [
  { value: "chuyen_khoan", label: "Chuyển khoản ngân hàng" },
  { value: "the", label: "Quẹt thẻ thanh toán" },
  { value: "tien_mat", label: "Tiền mặt tại quầy" },
];
