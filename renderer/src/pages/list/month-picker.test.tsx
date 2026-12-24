// Months kept as text ("2026-11"): the column shows them in the panel's language, and the filter is a month picker.
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { formatMonth } from "../../format";
import type { Page, Rows } from "../../schema";
import { fixture, json, renderPanel } from "../../test-utils/render-panel";

const page = () => {
  const page = structuredClone(fixture("page.shop-products-list")) as Page;
  page.table!.columns = [
    { type: "text", name: "person", label: "Nhân viên" },
    { type: "text", name: "month", label: "Tháng", month: true },
  ];
  page.table!.filters = [{ type: "month", name: "month", label: "Tháng" }];
  delete page.table!.default_sort;
  return page;
};
const rows = () => {
  const rows = structuredClone(fixture("rows.shop-products")) as Rows;
  rows.data = [{ _key: "1", _can: { update: true, delete: true }, person: "Trần Thu Hà", month: "2026-11" }];
  return rows;
};
const open = (path = "/admin/products") =>
  renderPanel(path, [
    ({ url }) => (url.pathname === "/admin/_schema" ? json(page()) : undefined),
    ({ url }) => (url.pathname === "/admin/_rows/products" ? json(rows()) : undefined),
  ]);

describe("months", () => {
  it("formats real months and leaves anything else alone", () => {
    expect([formatMonth("2026-11", "vi"), formatMonth("2026-02", "en")]).toEqual(["11/2026", "Feb 2026"]);
    expect([formatMonth("2026-13", "vi"), formatMonth("quý 1", "vi")]).toEqual(["2026-13", "quý 1"]);
  });

  it("shows 11/2026 in the column and filters by the stored value", async () => {
    const user = userEvent.setup();
    const { router, sent } = open("/admin/products?filter[month]=2025-12");
    expect(await within(await screen.findByRole("table")).findByText("11/2026")).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Tháng: 12/2025" }));
    expect(screen.getByRole("button", { name: "12/2025" }).getAttribute("aria-pressed")).toBe("true");
    await user.click(screen.getByRole("button", { name: "Năm sau" }));
    await user.click(screen.getByRole("button", { name: "11/2026" }));
    await waitFor(() => expect(new URLSearchParams(router.current().split("?")[1]).get("filter[month]")).toBe("2026-11"));
    await waitFor(() =>
      expect(sent("GET", "_rows/products").some(({ url }) => url.searchParams.get("filter[month]") === "2026-11")).toBe(true),
    );
    // The picker closes, and its button names the month.
    await user.click(await screen.findByRole("button", { name: "Tháng: 11/2026" }));
    await user.click(screen.getByRole("button", { name: "Tất cả" }));
    expect(await screen.findByRole("button", { name: "Tháng: tất cả" })).toBeTruthy();
  });
});
