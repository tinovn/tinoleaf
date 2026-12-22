// Shared option lists and badge palettes for the `nhan-su` (Nhân sự) demo industry.
import type { BadgeOption, Choice, ContextOption } from "@renderer/schema";

export const HR_BRANCHES: readonly ContextOption[] = [
  { value: "vp-hcm", label: "Văn phòng Hồ Chí Minh", note: "Trụ sở chính phía Nam" },
  { value: "vp-hn", label: "Văn phòng Hà Nội", note: "Chi nhánh phía Bắc" },
  { value: "vp-dn", label: "Văn phòng Đà Nẵng", note: "Chi nhánh miền Trung" },
] as const;

export const BRANCH_BADGES: [BadgeOption, ...BadgeOption[]] = [
  { value: "vp-hcm", label: "Hồ Chí Minh", color: "info" },
  { value: "vp-hn", label: "Hà Nội", color: "success" },
  { value: "vp-dn", label: "Đà Nẵng", color: "warning" },
];

export const BRANCH_CHOICES: Choice[] = HR_BRANCHES.map((b) => ({ value: b.value, label: b.label }));

export const CONTRACT_TYPE_BADGES: [BadgeOption, ...BadgeOption[]] = [
  { value: "chinh_thuc", label: "Chính thức", color: "success" },
  { value: "thu_viec", label: "Thử việc", color: "warning" },
  { value: "cong_tac_vien", label: "Cộng tác viên", color: "info" },
];

export const CONTRACT_TYPE_CHOICES: Choice[] = CONTRACT_TYPE_BADGES.map((b) => ({
  value: b.value,
  label: b.label,
}));

export const EMPLOYEE_STATUS_BADGES: [BadgeOption, ...BadgeOption[]] = [
  { value: "dang_lam", label: "Đang làm việc", color: "success" },
  { value: "thai_san", label: "Nghỉ thai sản", color: "info" },
  { value: "tam_nghi", label: "Tạm nghỉ", color: "warning" },
  { value: "nghi_viec", label: "Đã nghỉ việc", color: "danger" },
];

export const EMPLOYEE_STATUS_CHOICES: Choice[] = EMPLOYEE_STATUS_BADGES.map((b) => ({
  value: b.value,
  label: b.label,
}));

export const ATTENDANCE_STATUS_BADGES: [BadgeOption, ...BadgeOption[]] = [
  { value: "dung_gio", label: "Đúng giờ", color: "success" },
  { value: "di_muon", label: "Đi muộn", color: "warning" },
  { value: "nghi_phep", label: "Nghỉ có phép", color: "info" },
  { value: "cong_tac", label: "Đi công tác", color: "neutral" },
];

export const ATTENDANCE_STATUS_CHOICES: Choice[] = ATTENDANCE_STATUS_BADGES.map((b) => ({
  value: b.value,
  label: b.label,
}));

export const LEAVE_TYPE_BADGES: [BadgeOption, ...BadgeOption[]] = [
  { value: "phep_nam", label: "Phép năm", color: "info" },
  { value: "nghi_om", label: "Nghỉ ốm", color: "warning" },
  { value: "viec_rieng", label: "Việc riêng", color: "neutral" },
  { value: "cong_tac", label: "Công tác ngoài", color: "success" },
];

export const LEAVE_TYPE_CHOICES: Choice[] = LEAVE_TYPE_BADGES.map((b) => ({
  value: b.value,
  label: b.label,
}));

export const LEAVE_STATUS_BADGES: [BadgeOption, ...BadgeOption[]] = [
  { value: "cho_duyet", label: "Chờ duyệt", color: "warning" },
  { value: "da_duyet", label: "Đã duyệt", color: "success" },
  { value: "tu_choi", label: "Từ chối", color: "danger" },
  { value: "da_huy", label: "Đã huỷ", color: "neutral" },
];

export const LEAVE_STATUS_CHOICES: Choice[] = LEAVE_STATUS_BADGES.map((b) => ({
  value: b.value,
  label: b.label,
}));

export const PAYROLL_STATUS_BADGES: [BadgeOption, ...BadgeOption[]] = [
  { value: "ban_nhap", label: "Bản nháp", color: "neutral" },
  { value: "cho_duyet", label: "Chờ duyệt chi", color: "warning" },
  { value: "da_chi_tra", label: "Đã chi trả", color: "success" },
];

export const PAYROLL_STATUS_CHOICES: Choice[] = PAYROLL_STATUS_BADGES.map((b) => ({
  value: b.value,
  label: b.label,
}));

export const CANDIDATE_STAGE_BADGES: [BadgeOption, ...BadgeOption[]] = [
  { value: "ho_so_moi", label: "Hồ sơ mới", color: "neutral" },
  { value: "phong_van_vong_1", label: "Phỏng vấn vòng một", color: "info" },
  { value: "phong_van_chuyen_mon", label: "Phỏng vấn chuyên môn", color: "info" },
  { value: "de_nghi_nhan_viec", label: "Đề nghị nhận việc", color: "warning" },
  { value: "da_nhan_viec", label: "Đã nhận việc", color: "success" },
  { value: "tu_choi", label: "Không phù hợp", color: "danger" },
];

export const CANDIDATE_STAGE_CHOICES: Choice[] = CANDIDATE_STAGE_BADGES.map((b) => ({
  value: b.value,
  label: b.label,
}));

export const CANDIDATE_SOURCE_BADGES: [BadgeOption, ...BadgeOption[]] = [
  { value: "gioi_thieu", label: "Giới thiệu nội bộ", color: "success" },
  { value: "cong_viec_lam", label: "Cổng việc làm", color: "info" },
  { value: "truc_tiep", label: "Ứng tuyển trực tiếp", color: "neutral" },
];

export const CANDIDATE_SOURCE_CHOICES: Choice[] = CANDIDATE_SOURCE_BADGES.map((b) => ({
  value: b.value,
  label: b.label,
}));
