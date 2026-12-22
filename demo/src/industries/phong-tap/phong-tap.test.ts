// Domain invariant & catalog preview parity tests for `phong-tap`.
import { describe, expect, it } from "vitest";
import { addDays } from "../../data";
import { findCatalogIndustry } from "../catalog";
import { createIndustryServer } from "../../server/mock-server";
import phongTap from "./index";

function formatCompactMoneyVi(amount: number): string {
  const millions = amount / 1_000_000;
  const rounded = Math.round(millions * 10) / 10;
  return `${Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1).replace(".", ",")} tr`;
}

describe("phong-tap domain invariants and catalog preview parity", () => {
  it("matches catalog preview stats with live mock-server dashboard 30d KPIs", async () => {
    const entry = findCatalogIndustry("phong-tap");
    expect(entry?.shortName).toBe("Phòng tập");
    expect(entry?.preview?.stats).toHaveLength(3);

    const server = createIndustryServer(phongTap, { anchorDate: "2026-12-22", latencyMs: 0 });
    const res = await server.fetch(`https://tinoleaf.tino.page${server.basePath}/_widgets/pt-kpi-overview?period=30d&compare=1`);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { stats: Array<{ value: number }> };

    expect(entry!.preview!.stats[0].value).toBe(formatCompactMoneyVi(body.stats[0]!.value));
    expect(entry!.preview!.stats[1].value).toBe(String(body.stats[1]!.value));
    expect(entry!.preview!.stats[2].value).toBe(`${body.stats[3]!.value.toFixed(1).replace(".", ",")}%`);
  });

  it("enforces member expiry = start_date + plan duration, class cap, and exact receipt totals", () => {
    const seeded = phongTap.seed({ anchorDate: "2026-12-22" });
    const planDays = new Map((seeded.records["goi-tap"] ?? []).map((p) => [p._key, Number(p.duration_days)]));

    for (const m of seeded.records["hoi-vien"] ?? []) {
      const dur = planDays.get(String(m.plan_id));
      expect(dur).toBeDefined();
      expect(m.end_date).toBe(addDays(String(m.start_date), dur!));
    }
    for (const cls of seeded.records["lop-tap"] ?? []) {
      expect(Number(cls.registered_count)).toBeLessThanOrEqual(Number(cls.capacity));
    }
    for (const r of seeded.records["phieu-thu"] ?? []) {
      const items = (r.items as Array<{ quantity: number; unit_price: number }>) ?? [];
      const sum = items.reduce((s, it) => s + it.quantity * it.unit_price, 0);
      expect(r.subtotal).toBe(sum);
      expect(r.total_amount).toBe(Math.max(0, sum - Number(r.discount_amount ?? 0)));
    }
  });
});
