// Aggregated resource declarations for `gara` (Gara ô tô).
import type { DemoResourceSpec } from "../types";
import { lichHenGaraResource } from "./res-lich-hen-gara";
import { phieuSuaChuaResource } from "./res-phieu-sua-chua";
import { phuTungResource } from "./res-phu-tung";
import { thoSuaResource } from "./res-tho-sua";
import { xeKhachResource } from "./res-xe-khach";

export const garaResources: readonly DemoResourceSpec[] = [
  phieuSuaChuaResource,
  xeKhachResource,
  phuTungResource,
  thoSuaResource,
  lichHenGaraResource,
];
