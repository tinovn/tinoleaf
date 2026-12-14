// The "page past the end → last page" rule reads only the answer of the current query, never the placeholder rows
// kept from the previous one (another search with fewer pages).
import { act, screen, waitFor } from "@testing-library/react";
import { expect, it } from "vitest";
import { fixture, json, renderPanel, type Route } from "../../test-utils/render-panel";

it("going to page 4 of a longer list after a one-page search stays on page 4", async () => {
  const oneSearchPage: Route = (req) => {
    if (req.url.pathname !== "/admin/_rows/products" || !req.url.searchParams.get("q")) return undefined;
    const rows = fixture("rows.shop-products") as { data: unknown[]; last_page: number; current_page: number };
    return json({ ...rows, data: rows.data.slice(0, 1), current_page: 1, last_page: 1, from: 1, to: 1, total: 1 });
  };
  const { router, sent } = renderPanel("/admin/products?page=4", [oneSearchPage]);
  await screen.findAllByRole("row");
  act(() => router.navigate("/admin/products?q=banh"));
  await waitFor(() => expect(sent("GET", "_rows/products").some((r) => r.url.searchParams.get("q"))).toBe(true));
  act(() => router.navigate("/admin/products?page=4&per_page=10"));
  await waitFor(() =>
    expect(sent("GET", "_rows/products").some((r) => r.url.searchParams.get("per_page") === "10")).toBe(true),
  );
  await act(() => new Promise((resolve) => setTimeout(resolve, 50)));
  expect(router.current()).toBe("/admin/products?page=4&per_page=10");
});
