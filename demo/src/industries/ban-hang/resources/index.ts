// Aggregated resource list for `ban-hang` (Cửa hàng bán lẻ).
import type { DemoResourceSpec } from "../../types";
import { donHangResource } from "./don-hang";
import { khachHangResource, khuyenMaiResource } from "./khach-hang-khuyen-mai";
import { danhMucResource, sanPhamResource } from "./san-pham";

export const banHangResources: readonly DemoResourceSpec[] = [
  donHangResource,
  sanPhamResource,
  khachHangResource,
  danhMucResource,
  khuyenMaiResource,
];
