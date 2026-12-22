// Preview-consistency, shortName, listKpis, quickView, and domain-invariant tests for `ban-hang`.
import { formatMoneyCompact, formatPercent } from "@renderer/format";
import type { RepeaterItem, StatsData } from "@renderer/schema";
import { describe, expect, it } from "vitest";
import { createIndustryServer } from "../../server/mock-server";
import { findCatalogIndustry } from "../catalog";
import banHang from "./index";

describe("ban-hang industry contract & invariants", () => {
  it("declares shortName <= 12 chars and catalog preview matches live 30d dashboard KPIs across dates", async () => {
    const entry = findCatalogIndustry("ban-hang");
    expect(entry?.shortName).toBe("Bán hàng");
    expect(banHang.shortName).toBe("Bán hàng");
    expect([...banHang.shortName!].length).toBeLessThanOrEqual(12);
    expect(entry?.preview?.stats).toHaveLength(3);

    for (const anchorDate of ["2026-12-22", "2027-02-15"]) {
      const server = createIndustryServer(banHang, { anchorDate, latencyMs: 0 });
      const res = await server.fetch(`https://tinoleaf.tino.page${server.basePath}/_widgets/bh-kpi-overview?period=30d`);
      expect(res.status).toBe(200);
      const body = (await res.json()) as StatsData;

      const revStat = body.stats[0]!;
      const countStat = body.stats[1]!;
      const promoStat = body.stats[3]!;

      const norm = (s: string) => s.replace(/\s+/g, " ");
      expect(norm(entry!.preview!.stats[0].value)).toBe(norm(formatMoneyCompact(revStat.value, "VND", "vi")));
      expect(entry!.preview!.stats[1].value).toBe(String(countStat.value));
      expect(norm(entry!.preview!.stats[2].value)).toBe(norm(formatPercent(promoStat.value, "vi", 1)));

      // Donut total equals KPI Doanh thu ròng to the exact đồng
      const donutRes = await server.fetch(`https://tinoleaf.tino.page${server.basePath}/_widgets/bh-chart-category-share?period=30d`);
      expect(donutRes.status).toBe(200);
      const donut = (await donutRes.json()) as { series: Array<{ values: number[] }> };
      const donutSum = donut.series[0]!.values.reduce((a, b) => a + b, 0);
      expect(donutSum).toBe(revStat.value);
    }
  });

  it("maintains exact order arithmetic and exposes listKpis + quickView on don-hang", async () => {
    const server = createIndustryServer(banHang, { anchorDate: "2026-12-22", latencyMs: 0 });
    for (const ord of server.db.records("don-hang")) {
      const items = (ord.items as RepeaterItem[]) ?? [];
      const lineSum = items.reduce((s, it) => s + Number(it.quantity) * Number(it.unit_price), 0);
      expect(ord.subtotal).toBe(lineSum);
      expect(ord.total_amount).toBe(
        Math.max(0, Number(ord.subtotal) - Number(ord.discount_amount) + Number(ord.shipping_fee)),
      );
    }

    const kpiRes = await server.fetch(`https://tinoleaf.tino.page${server.basePath}/_list-kpis/don-hang`);
    expect(kpiRes.status).toBe(200);
    const chartRes = await server.fetch(`https://tinoleaf.tino.page${server.basePath}/_widgets/bh-list-chart-channel-donut`);
    expect(chartRes.status).toBe(200);
    const qvRes = await server.fetch(`https://tinoleaf.tino.page${server.basePath}/_infolist/don-hang/1?variant=quick_view`);
    expect(qvRes.status).toBe(200);
  });
});
