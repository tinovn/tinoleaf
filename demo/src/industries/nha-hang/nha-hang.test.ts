// Domain invariant & catalog preview parity tests for `nha-hang`.
import { describe, expect, it } from "vitest";
import { roundVnd } from "../../data";
import { findCatalogIndustry } from "../catalog";
import { createIndustryServer } from "../../server/mock-server";
import nhaHang from "./index";

function formatCompactMoneyVi(amount: number): string {
  const millions = amount / 1_000_000;
  const rounded = Math.round(millions * 10) / 10;
  return `${Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1).replace(".", ",")} tr`;
}

describe("nha-hang domain invariants and catalog preview parity", () => {
  it("matches catalog preview stats with live mock-server dashboard 30d KPIs", async () => {
    const entry = findCatalogIndustry("nha-hang");
    expect(entry?.shortName).toBe("Nhà hàng");
    expect(entry?.preview?.stats).toHaveLength(3);

    const server = createIndustryServer(nhaHang, { anchorDate: "2026-12-22", latencyMs: 0 });
    const res = await server.fetch(`https://tinoleaf.tino.page${server.basePath}/_widgets/nh-kpi-overview?period=30d&compare=1`);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { stats: Array<{ value: number }> };

    expect(entry!.preview!.stats[0].value).toBe(formatCompactMoneyVi(body.stats[0]!.value));
    expect(entry!.preview!.stats[1].value).toBe(String(body.stats[1]!.value));
    expect(entry!.preview!.stats[2].value).toBe(String(body.stats[3]!.value));
  });

  it("enforces exact bill math and non-negative ingredient stock", () => {
    const seeded = nhaHang.seed({ anchorDate: "2026-12-22" });
    for (const bill of seeded.records["hoa-don"] ?? []) {
      const items = (bill.items as Array<{ quantity: number; unit_price: number }>) ?? [];
      const sum = items.reduce((s, it) => s + it.quantity * it.unit_price, 0);
      expect(bill.subtotal).toBe(sum);
      expect(bill.service_fee).toBe(roundVnd(sum * 0.05));
      expect(bill.total_amount).toBe(Math.max(0, sum + Number(bill.service_fee) - Number(bill.discount_amount ?? 0)));
    }
    for (const ing of seeded.records["nguyen-lieu"] ?? []) {
      expect(Number(ing.stock_qty)).toBeGreaterThanOrEqual(0);
      expect(Number(ing.stock_value)).toBe(Number(ing.stock_qty) * Number(ing.unit_cost));
    }
  });
});
