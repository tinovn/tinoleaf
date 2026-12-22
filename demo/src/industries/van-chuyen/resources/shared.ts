// Shared badge and choice constants for `van-chuyen` (Vận chuyển).
import type { BadgeOption, Choice } from "@renderer/schema";
import { LOGISTICS_HUBS } from "../seed";

export const SHIPMENT_STATUS_BADGES: [BadgeOption, ...BadgeOption[]] = [
  { value: "cho_lay_hang", label: "Chờ lấy hàng", color: "warning" },
  { value: "da_lay_hang", label: "Đã lấy hàng", color: "info" },
  { value: "dang_giao", label: "Đang giao hàng", color: "info" },
  { value: "da_giao", label: "Giao thành công", color: "success" },
  { value: "giao_that_bai", label: "Giao thất bại", color: "danger" },
  { value: "hoan_hang", label: "Hoàn hàng", color: "neutral" },
];

export const SHIPMENT_STATUS_CHOICES: [Choice, ...Choice[]] = [
  { value: "cho_lay_hang", label: "Chờ lấy hàng" },
  { value: "da_lay_hang", label: "Đã lấy hàng" },
  { value: "dang_giao", label: "Đang giao hàng" },
  { value: "da_giao", label: "Giao thành công" },
  { value: "giao_that_bai", label: "Giao thất bại" },
  { value: "hoan_hang", label: "Hoàn hàng" },
];

export const DRIVER_STATUS_BADGES: [BadgeOption, ...BadgeOption[]] = [
  { value: "san_sang", label: "Sẵn sàng nhận tuyến", color: "success" },
  { value: "dang_chay_tuyen", label: "Đang chạy tuyến", color: "info" },
  { value: "tam_nghi", label: "Tạm nghỉ", color: "neutral" },
];

export const LICENSE_CLASS_CHOICES: [Choice, ...Choice[]] = [
  { value: "hang_b2", label: "Hạng B2 (xe tải nhẹ)" },
  { value: "hang_c", label: "Hạng C (xe tải trung)" },
  { value: "hang_fc", label: "Hạng FC (xe đầu kéo)" },
];

export const VEHICLE_TYPE_CHOICES: [Choice, ...Choice[]] = [
  { value: "xe_van_noi_thanh", label: "Xe tải van nội thành" },
  { value: "xe_tai_nhe", label: "Xe tải nhẹ 1,5 tấn" },
  { value: "xe_tai_trung", label: "Xe tải trung 3,5 tấn" },
  { value: "xe_tai_thung", label: "Xe tải thùng 8 tấn" },
];

export const VEHICLE_STATUS_BADGES: [BadgeOption, ...BadgeOption[]] = [
  { value: "hoat_dong", label: "Đang hoạt động", color: "success" },
  { value: "bao_tri", label: "Đang bảo trì", color: "warning" },
  { value: "du_phong", label: "Xe dự phòng", color: "neutral" },
];

export const COD_BATCH_STATUS_BADGES: [BadgeOption, ...BadgeOption[]] = [
  { value: "cho_doi_soat", label: "Chờ đối soát", color: "warning" },
  { value: "da_xac_nhan", label: "Đã xác nhận số liệu", color: "info" },
  { value: "da_chuyen_khoan", label: "Đã chuyển trả khách", color: "success" },
  { value: "lech_so_lieu", label: "Lệch số liệu", color: "danger" },
];

export const HUB_CHOICES: [Choice, ...Choice[]] = [
  { value: LOGISTICS_HUBS[0].value, label: LOGISTICS_HUBS[0].label },
  ...LOGISTICS_HUBS.slice(1).map((h) => ({ value: h.value, label: h.label })),
];
