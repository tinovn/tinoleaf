// Shared constants, badge styles, and choices for `dao-tao` (Trung tâm đào tạo).
import type { BadgeOption, Choice } from "@renderer/schema";

export const TRAINING_CAMPUSES = [
  { value: "co-so-q3", label: "Cơ sở Quận 3", note: "Thành phố Hồ Chí Minh" },
  { value: "co-so-td", label: "Cơ sở Thủ Đức", note: "Thành phố Hồ Chí Minh" },
  { value: "co-so-cg", label: "Cơ sở Cầu Giấy", note: "Thành phố Hà Nội" },
] as const;

export const TRAINING_PROGRAMS = [
  { value: "tieng_anh", label: "Tiếng Anh giao tiếp", defaultFeeK: 4800, weeks: 10 },
  { value: "luyen_thi", label: "Luyện thi chứng chỉ quốc tế", defaultFeeK: 7200, weeks: 12 },
  { value: "tin_hoc", label: "Tin học văn phòng ứng dụng", defaultFeeK: 3400, weeks: 8 },
  { value: "lap_trinh", label: "Lập trình ứng dụng thực hành", defaultFeeK: 9600, weeks: 16 },
  { value: "thiet_ke", label: "Thiết kế đồ hoạ căn bản", defaultFeeK: 6200, weeks: 10 },
] as const;

export const PROGRAM_BADGES: [BadgeOption, ...BadgeOption[]] = [
  { value: "tieng_anh", label: "Tiếng Anh giao tiếp", color: "info" },
  { value: "luyen_thi", label: "Luyện thi chứng chỉ", color: "warning" },
  { value: "tin_hoc", label: "Tin học văn phòng", color: "neutral" },
  { value: "lap_trinh", label: "Lập trình ứng dụng", color: "success" },
  { value: "thiet_ke", label: "Thiết kế đồ hoạ", color: "danger" },
];

export const CLASS_STATUS_BADGES: [BadgeOption, ...BadgeOption[]] = [
  { value: "tuyen_sinh", label: "Đang tuyển sinh", color: "warning" },
  { value: "dang_hoc", label: "Đang giảng dạy", color: "info" },
  { value: "hoan_thanh", label: "Đã kết thúc", color: "success" },
  { value: "tam_dung", label: "Tạm dừng", color: "danger" },
];

export const STUDENT_TUITION_BADGES: [BadgeOption, ...BadgeOption[]] = [
  { value: "da_dong_du", label: "Đã đóng đủ", color: "success" },
  { value: "con_no", label: "Còn công nợ", color: "warning" },
  { value: "bao_luu", label: "Đang bảo lưu", color: "neutral" },
];

export const TUITION_INVOICE_BADGES: [BadgeOption, ...BadgeOption[]] = [
  { value: "da_thu_du", label: "Đã thu đủ", color: "success" },
  { value: "thu_mot_phan", label: "Thu một phần", color: "info" },
  { value: "chua_thu", label: "Chưa thu", color: "warning" },
  { value: "qua_han", label: "Quá hạn đóng", color: "danger" },
];

export const ATTENDANCE_STATUS_BADGES: [BadgeOption, ...BadgeOption[]] = [
  { value: "co_mat", label: "Có mặt", color: "success" },
  { value: "di_muon", label: "Đi muộn", color: "warning" },
  { value: "vang_co_phep", label: "Vắng có phép", color: "info" },
  { value: "vang_khong_phep", label: "Vắng không phép", color: "danger" },
];

export const PROGRAM_CHOICES: Choice[] = TRAINING_PROGRAMS.map((p) => ({ value: p.value, label: p.label }));
export const CLASS_STATUS_CHOICES: Choice[] = CLASS_STATUS_BADGES.map((b) => ({ value: b.value, label: b.label }));
export const TUITION_STATUS_CHOICES: Choice[] = TUITION_INVOICE_BADGES.map((b) => ({ value: b.value, label: b.label }));
export const ATTENDANCE_STATUS_CHOICES: Choice[] = ATTENDANCE_STATUS_BADGES.map((b) => ({ value: b.value, label: b.label }));

export const SESSION_SLOT_CHOICES: Choice[] = [
  { value: "sang", label: "Ca sáng (08:30 - 10:30)" },
  { value: "chieu", label: "Ca chiều (14:00 - 16:00)" },
  { value: "toi", label: "Ca tối (18:30 - 20:30)" },
];
