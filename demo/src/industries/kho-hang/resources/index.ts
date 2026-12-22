// Aggregated resource list for `kho-hang` (Kho hàng).
import type { DemoResourceSpec } from "../../types";
import { hangHoaResource } from "./hang-hoa";
import { kiemKeResource, nhaCungCapResource } from "./kiem-ke-ncc";
import { phieuNhapResource, phieuXuatResource } from "./nhap-xuat";

export const khoHangResources: readonly DemoResourceSpec[] = [
  hangHoaResource,
  phieuNhapResource,
  phieuXuatResource,
  kiemKeResource,
  nhaCungCapResource,
];
