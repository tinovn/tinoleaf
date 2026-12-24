// `hide_below: "xl"` (schema/v1 1.25) in a table without a column menu, at the widths where it starts and ends.
import { screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Column, Page } from "../../schema";
import { fixture, json, renderPanel } from "../../test-utils/render-panel";
import { windowOf } from "../../test-utils/window-of";
import { toTableColumn } from "./index";

afterEach(() => vi.unstubAllGlobals());

const column = (hide_below?: Column["hide_below"]): Column => ({ type: "text", name: "sku", label: "SKU", hide_below });

describe("hide_below", () => {
  it("leaves md and lg to the design system, and xl to the width of the window", () => {
    const ctx = {} as Parameters<typeof toTableColumn>[1];
    const hidden = (["md", "lg", "xl", undefined] as const).map((below) => toTableColumn(column(below), ctx).hideBelow);
    expect(hidden).toEqual(["md", "desk", undefined, undefined]);
  });

  it.each([
    [767, true],
    [768, false],
    [1200, false],
    [1279, false],
    [1280, true],
    [1440, true],
  ])("at %i px shows an xl column: %s", async (width, shown) => {
    windowOf(width);
    const page = structuredClone(fixture("page.shop-products-list")) as Page;
    page.table!.columns = [{ type: "text", name: "name", label: "Tên" }, column("xl")];
    renderPanel("/admin/products", [
      ({ url }) => (url.pathname === "/admin/_schema" && url.searchParams.get("page") === "products" ? json(page) : undefined),
    ]);
    await screen.findByText("Bánh kem dâu 20 cm");
    const heads = screen.getAllByRole("columnheader").map((head) => head.textContent);
    expect(heads.includes("SKU")).toBe(shown);
  });
});
