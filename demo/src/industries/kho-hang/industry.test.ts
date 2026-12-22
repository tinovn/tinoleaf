// Preview-consistency, shortName, listKpis, quickView, and non-negative inventory tests for `kho-hang`.
import { formatMoneyCompact } from "@renderer/format";
import type { StatsData } from "@renderer/schema";
import { describe, expect, it } from "vitest";
import { createIndustryServer } from "../../server/mock-server";
import { findCatalogIndustry } from "../catalog";
import khoHang from "./index";

describe("kho-hang industry contract & invariants", () => {
  it("declares shortName <= 12 chars and catalog preview matches live 30d dashboard KPIs across dates", async () => {
    const entry = findCatalogIndustry("kho-hang");
    expect(entry?.shortName).toBe("Kho hàng");
    expect(khoHang.shortName).toBe("Kho hàng");
    expect([...khoHang.shortName!].length).toBeLessThanOrEqual(12);
    expect(entry?.preview?.stats).toHaveLength(3);

    for (const anchorDate of ["2026-12-22", "2027-02-15"]) {
      const server = createIndustryServer(khoHang, { anchorDate, latencyMs: 0 });
      const res = await server.fetch(`https://tinoleaf.tino.page${server.basePath}/_widgets/kh-kpi-overview?period=30d`);
      expect(res.status).toBe(200);
      const body = (await res.json()) as StatsData;

      const norm = (s: string) => s.replace(/\s+/g, " ");
      expect(norm(entry!.preview!.stats[0].value)).toBe(norm(formatMoneyCompact(body.stats[0]!.value, "VND", "vi")));
      expect(norm(entry!.preview!.stats[1].value)).toBe(norm(formatMoneyCompact(body.stats[1]!.value, "VND", "vi")));
      expect(entry!.preview!.stats[2].value).toBe(String(body.stats[3]!.value));
    }
  });

  it("enforces non-negative stock quantities and exposes listKpis + quickView on hang-hoa", async () => {
    const server = createIndustryServer(khoHang, { anchorDate: "2026-12-22", latencyMs: 0 });
    for (const item of server.db.records("hang-hoa")) {
      const qty = Number(item.stock_qty);
      const reserved = Number(item.reserved_qty);
      expect(qty).toBeGreaterThanOrEqual(0);
      expect(reserved).toBeGreaterThanOrEqual(0);
      expect(reserved).toBeLessThanOrEqual(qty);
      expect(item.available_qty).toBe(qty - reserved);
      expect(item.inventory_value).toBe(qty * Number(item.unit_cost));
    }

    const kpiRes = await server.fetch(`https://tinoleaf.tino.page${server.basePath}/_list-kpis/hang-hoa`);
    expect(kpiRes.status).toBe(200);
    const chartRes = await server.fetch(`https://tinoleaf.tino.page${server.basePath}/_widgets/kh-list-chart-stock-status`);
    expect(chartRes.status).toBe(200);
    const qvRes = await server.fetch(`https://tinoleaf.tino.page${server.basePath}/_infolist/hang-hoa/1?variant=quick_view`);
    expect(qvRes.status).toBe(200);
  });
});
