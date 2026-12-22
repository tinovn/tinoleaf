// Aggregated resource list for `van-chuyen` (Vận chuyển).
import type { DemoResourceSpec } from "../../types";
import { doiSoatThuHoResource } from "./doi-soat-thu-ho";
import { taiXeResource, tuyenResource, xeResource } from "./doi-xe-tuyen";
import { vanDonResource } from "./van-don";

export const vanChuyenResources: readonly DemoResourceSpec[] = [
  vanDonResource,
  taiXeResource,
  xeResource,
  tuyenResource,
  doiSoatThuHoResource,
];
