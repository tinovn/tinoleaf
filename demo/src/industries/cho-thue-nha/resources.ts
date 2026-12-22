// Aggregated resource declarations for `cho-thue-nha` (Cho thuê căn hộ).
import type { DemoResourceSpec } from "../types";
import { canHoResource } from "./res-can-ho";
import { hoaDonThangResource } from "./res-hoa-don-thang";
import { hopDongThueResource } from "./res-hop-dong-thue";
import { khachThueResource } from "./res-khach-thue";
import { toaNhaResource } from "./res-toa-nha";

export const choThueNhaResources: readonly DemoResourceSpec[] = [
  hopDongThueResource,
  toaNhaResource,
  canHoResource,
  khachThueResource,
  hoaDonThangResource,
];
