// Verifies that `nhan-su` catalog preview stats stay synchronized with live mock-server dashboard KPIs.
import { describe, expect, it } from "vitest";
import { createIndustryServer } from "../../server/mock-server";
import { findCatalogIndustry } from "../catalog";
import nhanSu from "./index";

describe("nhan-su catalog preview consistency", () => {
  it("matches live mock-server dashboard 30d KPI values", async () => {
    const entry = findCatalogIndustry("nhan-su");
    expect(entry?.shortName).toBe("Nhân sự");
    expect(entry?.preview).toBeDefined();

    const server = createIndustryServer(nhanSu, { anchorDate: "2026-12-22", latencyMs: 0 });
    const res = await server.fetch(`https://tinoleaf.tino.page${server.basePath}/_widgets/hr-kpi-overview?period=30d`);
    expect(res.status).toBe(200);
    const data = (await res.json()) as { stats: Array<{ value: number }> };

    const checkIns = data.stats[0]!.value;
    const onTimeRate = data.stats[1]!.value;
    const payrollVnd = data.stats[3]!.value;

    expect(entry!.preview!.stats[0].value).toBe(`${checkIns.toLocaleString("vi-VN")} lượt`);
    expect(entry!.preview!.stats[1].value).toBe(`${onTimeRate.toFixed(1).replace(".", ",")}%`);
    expect(entry!.preview!.stats[2].value).toBe(`${(payrollVnd / 1_000_000_000).toFixed(1).replace(".", ",")} tỷ`);
  });
});
