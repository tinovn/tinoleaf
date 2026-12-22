// Verifies that `cho-thue-nha` catalog preview stats stay synchronized with live mock-server dashboard KPIs.
import { describe, expect, it } from "vitest";
import { createIndustryServer } from "../../server/mock-server";
import { findCatalogIndustry } from "../catalog";
import choThueNha from "./index";

describe("cho-thue-nha catalog preview consistency", () => {
  it("matches live mock-server dashboard 30d KPI values", async () => {
    const entry = findCatalogIndustry("cho-thue-nha");
    expect(entry?.shortName).toBe("Cho thuê");
    expect(entry?.preview).toBeDefined();

    const server = createIndustryServer(choThueNha, { anchorDate: "2026-12-22", latencyMs: 0 });
    const res = await server.fetch(`https://tinoleaf.tino.page${server.basePath}/_widgets/ctn-kpi-overview?period=30d`);
    expect(res.status).toBe(200);
    const data = (await res.json()) as { stats: Array<{ value: number }> };

    const occupancyPct = data.stats[0]!.value;
    const collectedVnd = data.stats[1]!.value;
    const paidInvoices = data.stats[2]!.value;

    expect(entry!.preview!.stats[0].value).toBe(`${occupancyPct.toFixed(1).replace(".", ",")}%`);
    expect(entry!.preview!.stats[1].value).toBe(`${(collectedVnd / 1_000_000).toFixed(1).replace(".", ",")} tr`);
    expect(entry!.preview!.stats[2].value).toBe(`${paidInvoices.toLocaleString("vi-VN")} phiếu`);
  });
});
