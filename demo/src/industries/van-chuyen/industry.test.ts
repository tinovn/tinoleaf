// Preview-consistency, shortName, listKpis, quickView, and COD/schedule invariant tests for `van-chuyen`.
import { formatMoneyCompact, formatPercent } from "@renderer/format";
import type { RepeaterItem, StatsData } from "@renderer/schema";
import { describe, expect, it } from "vitest";
import { createIndustryServer } from "../../server/mock-server";
import { findCatalogIndustry } from "../catalog";
import vanChuyen from "./index";

describe("van-chuyen industry contract & invariants", () => {
  it("declares shortName <= 12 chars and catalog preview matches live 30d dashboard KPIs across dates", async () => {
    const entry = findCatalogIndustry("van-chuyen");
    expect(entry?.shortName).toBe("Vận chuyển");
    expect(vanChuyen.shortName).toBe("Vận chuyển");
    expect([...vanChuyen.shortName!].length).toBeLessThanOrEqual(12);
    expect(entry?.preview?.stats).toHaveLength(3);

    for (const anchorDate of ["2026-12-22", "2027-02-15"]) {
      const server = createIndustryServer(vanChuyen, { anchorDate, latencyMs: 0 });
      const res = await server.fetch(`https://tinoleaf.tino.page${server.basePath}/_widgets/vc-kpi-overview?period=30d`);
      expect(res.status).toBe(200);
      const body = (await res.json()) as StatsData;

      const norm = (s: string) => s.replace(/\s+/g, " ");
      expect(entry!.preview!.stats[0].value).toBe(String(body.stats[0]!.value));
      expect(norm(entry!.preview!.stats[1].value)).toBe(norm(formatPercent(body.stats[1]!.value, "vi", 1)));
      expect(norm(entry!.preview!.stats[2].value)).toBe(norm(formatMoneyCompact(body.stats[2]!.value, "VND", "vi")));
    }
  });

  it("enforces delivery dates, vehicle maintenance order, exact COD arithmetic, and listKpis + quickView", async () => {
    const server = createIndustryServer(vanChuyen, { anchorDate: "2026-12-22", latencyMs: 0 });
    for (const sh of server.db.records("van-don")) {
      expect(Date.parse(String(sh.promised_at))).toBeGreaterThan(Date.parse(String(sh.pickup_at)));
      if (sh.delivered_at) {
        expect(Date.parse(String(sh.delivered_at))).toBeGreaterThan(Date.parse(String(sh.pickup_at)));
      }
    }
    for (const veh of server.db.records("xe")) {
      expect(String(veh.next_maintenance_date) > String(veh.last_maintenance_date)).toBe(true);
    }
    for (const batch of server.db.records("doi-soat-thu-ho")) {
      const lines = (batch.items as RepeaterItem[]) ?? [];
      const codSum = lines.reduce((s, l) => s + Number(l.cod_amount), 0);
      const feeSum = lines.reduce((s, l) => s + Number(l.shipping_fee), 0);
      expect(batch.total_cod).toBe(codSum);
      expect(batch.total_fee).toBe(feeSum);
      expect(batch.net_payable).toBe(codSum - feeSum);
    }

    const kpiRes = await server.fetch(`https://tinoleaf.tino.page${server.basePath}/_list-kpis/van-don`);
    expect(kpiRes.status).toBe(200);
    const chartRes = await server.fetch(`https://tinoleaf.tino.page${server.basePath}/_widgets/vc-list-chart-status`);
    expect(chartRes.status).toBe(200);
    const qvRes = await server.fetch(`https://tinoleaf.tino.page${server.basePath}/_infolist/van-don/1?variant=quick_view`);
    expect(qvRes.status).toBe(200);
  });
});
