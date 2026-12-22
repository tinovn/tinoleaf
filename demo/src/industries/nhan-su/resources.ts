// Aggregated resource declarations for `nhan-su` (Nhân sự).
import type { DemoResourceSpec } from "../types";
import { bangLuongResource } from "./res-bang-luong";
import { chamCongResource } from "./res-cham-cong";
import { nghiPhepResource } from "./res-nghi-phep";
import { nhanVienResource } from "./res-nhan-vien";
import { phongBanResource } from "./res-phong-ban";
import { ungVienResource } from "./res-ung-vien";

export const nhanSuResources: readonly DemoResourceSpec[] = [
  nhanVienResource,
  phongBanResource,
  chamCongResource,
  nghiPhepResource,
  bangLuongResource,
  ungVienResource,
];
