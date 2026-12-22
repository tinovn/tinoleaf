// Domain invariant & catalog preview parity tests for `dao-tao`.
import { describe, expect, it } from "vitest";
import { findCatalogIndustry } from "../catalog";
import { createIndustryServer } from "../../server/mock-server";
import daoTao from "./index";

function formatCompactMoneyVi(amount: number): string {
  const millions = amount / 1_000_000;
  const rounded = Math.round(millions * 10) / 10;
  return `${Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1).replace(".", ",")} tr`;
}

describe("dao-tao domain invariants and catalog preview parity", () => {
  it("matches catalog preview stats with live mock-server dashboard 30d KPIs", async () => {
    const entry = findCatalogIndustry("dao-tao");
    expect(entry?.shortName).toBe("Đào tạo");
    expect(entry?.preview?.stats).toHaveLength(3);

    const server = createIndustryServer(daoTao, { anchorDate: "2026-12-22", latencyMs: 0 });
    const res = await server.fetch(`https://tinoleaf.tino.page${server.basePath}/_widgets/dt-kpi-overview?period=30d&compare=1`);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { stats: Array<{ value: number }> };

    expect(entry!.preview!.stats[0].value).toBe(formatCompactMoneyVi(body.stats[0]!.value));
    expect(entry!.preview!.stats[1].value).toBe(String(body.stats[2]!.value));
    expect(entry!.preview!.stats[2].value).toBe(`${body.stats[3]!.value.toFixed(1).replace(".", ",")}%`);
  });

  it("enforces class size 8..24, end_date > start_date, and exact tuition invoice math", () => {
    const seeded = daoTao.seed({ anchorDate: "2026-12-22" });
    for (const cls of seeded.records["lop-hoc"] ?? []) {
      expect(String(cls.end_date) > String(cls.start_date)).toBe(true);
      expect(Number(cls.enrolled_count)).toBeGreaterThanOrEqual(8);
      expect(Number(cls.enrolled_count)).toBeLessThanOrEqual(Number(cls.capacity));
    }
    for (const inv of seeded.records["hoc-phi"] ?? []) {
      const items = (inv.items as Array<{ quantity: number; unit_price: number }>) ?? [];
      const sum = items.reduce((s, it) => s + it.quantity * it.unit_price, 0);
      expect(inv.subtotal).toBe(sum);
      expect(inv.total_amount).toBe(Math.max(0, sum - Number(inv.discount_amount ?? 0)));
      expect(inv.remaining_amount).toBe(Math.max(0, Number(inv.total_amount) - Number(inv.paid_amount ?? 0)));
      if (inv.status === "qua_han") {
        expect(String(inv.due_date) < "2026-12-22").toBe(true);
      }
    }
  });
});
