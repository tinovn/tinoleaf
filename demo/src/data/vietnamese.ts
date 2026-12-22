// Shared Vietnamese demo data helpers: clearly synthetic emails (@example.com), phone numbers (0900 000 xxx),
// Vietnamese full names, fictional enterprise names, street addresses, and accent-insensitive folding.
// Never emits real-looking CCCD, tax codes, license plates, bank account numbers, or real company/brand names.
import type { Rng } from "./rng";

const LAST_NAMES = [
  "Nguyễn",
  "Trần",
  "Lê",
  "Phạm",
  "Hoàng",
  "Phan",
  "Vũ",
  "Đặng",
  "Bùi",
  "Đỗ",
  "Hồ",
  "Ngô",
  "Dương",
  "Lý",
] as const;

const FEMALE_MIDDLE_GIVEN = [
  ["Thị", "Lan"],
  ["Minh", "Anh"],
  ["Ngọc", "Bích"],
  ["Thu", "Hà"],
  ["Thanh", "Trúc"],
  ["Phương", "Thảo"],
  ["Khánh", "Linh"],
  ["Bảo", "Châu"],
  ["Mai", "Phương"],
  ["Thảo", "Vy"],
  ["Hồng", "Nhung"],
  ["Diệu", "Hiền"],
  ["Quỳnh", "Như"],
  ["Tuyết", "Mai"],
  ["Kim", "Ngân"],
  ["Ánh", "Dương"],
] as const;

const MALE_MIDDLE_GIVEN = [
  ["Văn", "Hùng"],
  ["Minh", "Khoa"],
  ["Quốc", "Bảo"],
  ["Đức", "Thịnh"],
  ["Hoàng", "Nam"],
  ["Gia", "Huy"],
  ["Tuấn", "Kiệt"],
  ["Thành", "Đạt"],
  ["Hữu", "Phước"],
  ["Trọng", "Nghĩa"],
  ["Đăng", "Khôi"],
  ["Nhật", "Minh"],
  ["Thanh", "Tùng"],
  ["Anh", "Tuấn"],
  ["Đình", "Phong"],
  ["Quang", "Vinh"],
] as const;

const STREETS = [
  "Nguyễn Văn Cừ",
  "Lê Văn Sỹ",
  "Trần Hưng Đạo",
  "Phan Đình Phùng",
  "Điện Biên Phủ",
  "Hoàng Hoa Thám",
  "Lý Thường Kiệt",
  "Hai Bà Trưng",
  "Nguyễn Thị Minh Khai",
  "Cách Mạng Tháng Tám",
  "Võ Văn Tần",
  "Phan Xích Long",
] as const;

const DISTRICTS_CITIES = [
  "Phường Đa Kao, Quận 1, Thành phố Hồ Chí Minh",
  "Phường Võ Thị Sáu, Quận 3, Thành phố Hồ Chí Minh",
  "Phường Tân Phong, Quận 7, Thành phố Hồ Chí Minh",
  "Phường Hiệp Phú, Thành phố Thủ Đức, Thành phố Hồ Chí Minh",
  "Phường Dịch Vọng, Quận Cầu Giấy, Thành phố Hà Nội",
  "Phường Láng Hạ, Quận Đống Đa, Thành phố Hà Nội",
  "Phường Bách Khoa, Quận Hai Bà Trưng, Thành phố Hà Nội",
  "Phường Hải Châu 1, Quận Hải Châu, Thành phố Đà Nẵng",
  "Phường An Hải Bắc, Quận Sơn Trà, Thành phố Đà Nẵng",
  "Phường Xuân Khánh, Quận Ninh Kiều, Thành phố Cần Thơ",
  "Phường Lộc Thọ, Thành phố Nha Trang, Tỉnh Khánh Hoà",
  "Phường 1, Thành phố Đà Lạt, Tỉnh Lâm Đồng",
] as const;

const FICTIONAL_ORGS = [
  "Công ty Giải pháp Minh Nhật",
  "Công ty Thiết bị Thành Đông",
  "Doanh nghiệp Thương mại Bình An",
  "Công ty Nội thất Lam Sơn",
  "Công ty Phân phối Hải Vân",
  "Đơn vị Vận hành Phương Nam",
  "Công ty Kỹ thuật Quang Minh",
  "Doanh nghiệp Dịch vụ Trường Xuân",
  "Công ty Cung ứng Nam Việt Hưng",
  "Công ty Sản xuất Đông Á Mới",
  "Doanh nghiệp Cơ điện Thuận Phát",
  "Công ty Thực phẩm Xanh Đồng Nội",
  "Công ty Vật tư Hồng Hà Bắc",
  "Đơn vị Tư vấn Kiến trúc An Khang",
  "Công ty Bao bì Tân Bình Minh",
  "Doanh nghiệp Nông sản Cao Nguyên Xanh",
  "Công ty Điện lạnh Phú Hưng Thịnh",
  "Công ty Dệt may Sông Hàn Mới",
] as const;

/** Vietnamese accent-insensitive and case-insensitive folding matching Tinoleaf server semantics. */
export function foldVi(input: unknown): string {
  return String(input ?? "")
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/[đĐ]/g, "d")
    .toLowerCase();
}

export function slugifyVi(input: string): string {
  return foldVi(input)
    .replace(/[^a-z0-9]+/g, ".")
    .replace(/^\.+|\.+$/g, "");
}

export interface DemoPerson {
  readonly fullName: string;
  readonly gender: "male" | "female";
  readonly email: string;
  readonly phone: string;
  readonly address: string;
  readonly avatarUrl: string;
}

/** Formats a clearly synthetic demo phone number: `0900 000 xxx` (000..999). */
export function demoPhone(serial: number): string {
  const n = ((Math.abs(Math.trunc(serial)) % 900) + 100);
  return `0900 000 ${String(n).padStart(3, "0")}`;
}

/** Formats a clearly synthetic demo email ending in `@example.com`. */
export function demoEmail(nameOrHandle: string, serial?: number): string {
  const base = slugifyVi(nameOrHandle) || "nguoi.dung";
  const suffix = serial !== undefined ? `.${String(Math.abs(Math.trunc(serial)))}` : "";
  return `${base}${suffix}@example.com`;
}

/** Masks a synthetic demo phone number (`0900 000 123` -> `0900 *** 123`) for `masked: true` columns. */
export function maskDemoPhone(phone: unknown): string {
  const raw = String(phone ?? "").trim();
  if (!raw) return "";
  const digits = raw.replace(/\D/g, "");
  if (digits.length >= 7) {
    return `${digits.slice(0, 4)} *** ${digits.slice(-3)}`;
  }
  return "***";
}

export function demoAddress(rng: Rng): string {
  const houseNo = rng.int(12, 389);
  const street = rng.pick(STREETS);
  const area = rng.pick(DISTRICTS_CITIES);
  return `Số ${houseNo} ${street}, ${area}`;
}

export function demoOrganization(indexOrRng: number | Rng): string {
  if (typeof indexOrRng === "number") {
    return FICTIONAL_ORGS[Math.abs(Math.trunc(indexOrRng)) % FICTIONAL_ORGS.length]!;
  }
  return indexOrRng.pick(FICTIONAL_ORGS);
}

export function demoAvatarUrl(serial: number): string {
  const idx = (Math.abs(Math.trunc(serial)) % 6) + 1;
  return `/demo/media/avatar-${idx}.svg`;
}

export function demoPerson(rng: Rng, serial: number): DemoPerson {
  const gender: "male" | "female" = rng.chance(0.52) ? "female" : "male";
  const last = rng.pick(LAST_NAMES);
  const [middle, given] = gender === "female" ? rng.pick(FEMALE_MIDDLE_GIVEN) : rng.pick(MALE_MIDDLE_GIVEN);
  const fullName = `${last} ${middle} ${given}`;
  const handle = `${slugifyVi(given)}.${slugifyVi(last)}`;
  return {
    fullName,
    gender,
    email: demoEmail(handle, serial),
    phone: demoPhone(serial),
    address: demoAddress(rng),
    avatarUrl: demoAvatarUrl(serial),
  };
}

/** Formats a sequential business document code such as `LH-0001` or `HD-2026-015`. */
export function demoCode(prefix: string, serial: number, pad = 4): string {
  return `${prefix}-${String(Math.max(1, Math.trunc(serial))).padStart(pad, "0")}`;
}
