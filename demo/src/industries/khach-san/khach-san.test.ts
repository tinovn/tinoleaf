// Domain invariant & catalog preview parity tests for `khach-san`.
import { describe, expect, it } from "vitest";
import { diffDays } from "../../data";
import { findCatalogIndustry } from "../catalog";
import { createIndustryServer } from "../../server/mock-server";
import khachSan from "./index";

function formatCompactMoneyVi(amount: number): string {
  const millions = amount / 1_000_000;
  const rounded = Math.round(millions * 10) / 10;
  return `${Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1).replace(".", ",")} tr`;
}

describe("khach-san domain invariants and catalog preview parity", () => {
  it("matches catalog preview stats with live mock-server dashboard 30d KPIs and keeps occupancy in 55..80%", async () => {
    const entry = findCatalogIndustry("khach-san");
    expect(entry?.shortName).toBe("Khách sạn");
    expect(entry?.preview?.stats).toHaveLength(3);

    const server = createIndustryServer(khachSan, { anchorDate: "2026-12-22", latencyMs: 0 });
    const res = await server.fetch(`https://tinoleaf.tino.page${server.basePath}/_widgets/ks-kpi-overview?period=30d&compare=1`);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { stats: Array<{ value: number }> };

    expect(entry!.preview!.stats[0].value).toBe(formatCompactMoneyVi(body.stats[0]!.value));
    expect(entry!.preview!.stats[1].value).toBe(String(body.stats[1]!.value));
    expect(entry!.preview!.stats[2].value).toBe(`${body.stats[3]!.value.toFixed(1).replace(".", ",")}%`);
    expect(body.stats[3]!.value).toBeGreaterThanOrEqual(55);
    expect(body.stats[3]!.value).toBeLessThanOrEqual(80);
  });

  it("enforces check_out_date > check_in_date, exact nights, and exact booking total", () => {
    const seeded = khachSan.seed({ anchorDate: "2026-12-22" });
    for (const bk of seeded.records["dat-phong"] ?? []) {
      const nights = diffDays(String(bk.check_in_date), String(bk.check_out_date));
      expect(nights).toBeGreaterThanOrEqual(1);
      expect(bk.nights).toBe(nights);
      expect(bk.total_amount).toBe(nights * Number(bk.nightly_rate) + Number(bk.extra_service_total ?? 0));
    }
  });
});
