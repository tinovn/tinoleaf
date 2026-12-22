// Verifies that `gara` catalog preview stats stay synchronized with live mock-server dashboard KPIs.
import { describe, expect, it } from "vitest";
import { createIndustryServer } from "../../server/mock-server";
import { findCatalogIndustry } from "../catalog";
import gara from "./index";

describe("gara catalog preview consistency", () => {
  it("matches live mock-server dashboard 30d KPI values and identical revenue across widgets", async () => {
    const entry = findCatalogIndustry("gara");
    expect(entry?.shortName).toBe("Gara");
    expect(entry?.preview).toBeDefined();

    const server = createIndustryServer(gara, { anchorDate: "2026-12-22", latencyMs: 0 });
    const kpiRes = await server.fetch(`https://tinoleaf.tino.page${server.basePath}/_widgets/gara-kpi-overview?period=30d`);
    expect(kpiRes.status).toBe(200);
    const kpi = (await kpiRes.json()) as { stats: Array<{ value: number }> };

    const grpRes = await server.fetch(`https://tinoleaf.tino.page${server.basePath}/_widgets/gara-chart-service-groups?period=30d`);
    expect(grpRes.status).toBe(200);
    const grp = (await grpRes.json()) as { series: Array<{ values: number[] }> };

    const revVnd = kpi.stats[0]!.value;
    const grpTotal = grp.series[0]!.values.reduce((a, b) => a + b, 0);
    expect(grpTotal).toBe(revVnd);

    expect(entry!.preview!.stats[0].value).toBe(`${(revVnd / 1_000_000).toFixed(1).replace(".", ",")} tr`);
    expect(entry!.preview!.stats[1].value).toBe(`${kpi.stats[1]!.value.toLocaleString("vi-VN")} phiếu`);
    expect(entry!.preview!.stats[2].value).toBe(`${kpi.stats[3]!.value.toLocaleString("vi-VN")} lượt`);
  });
});
