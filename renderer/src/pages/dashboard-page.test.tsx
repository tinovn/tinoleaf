// Overview layout: `main` and `side` share a row only as neighbours; anything else takes the whole row.
import { screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { Widget } from "../schema";
import { fixture, json, renderPanel, type Route } from "../test-utils/render-panel";
import { wholeRows } from "./dashboard-page";

const w = (span?: "full" | "main" | "side") => ({ type: "stats", id: `w-${span ?? "none"}`, ...(span && { span }) }) as Widget;

describe("wholeRows", () => {
  it.each([
    [[undefined], [true]],
    [["main"], [true]],
    [["side"], [true]],
    [["main", "side"], [false, false]],
    [["side", "main"], [false, false]],
    [["main", "main"], [true, true]],
    [["main", "full", "side"], [true, true, true]],
    [["main", "side", "main"], [false, false, true]],
    [["full", "main", "side", "side"], [true, false, false, true]],
  ] as const)("%j → %j", (spans, whole) => {
    expect(wholeRows(spans.map((span) => w(span)))).toEqual(whole);
  });
});

it("a table widget marked main with nothing beside it spans the whole row", async () => {
  const mainOnly: Route = (req) => {
    if (req.url.pathname !== "/admin/_schema") return undefined;
    const page = fixture("page.shop-dashboard") as { widgets: { type: string; span?: string }[] };
    for (const widget of page.widgets) if (widget.type === "table") widget.span = "main";
    return json(page);
  };
  renderPanel("/admin", [mainOnly]);
  const latest = await screen.findByRole("region", { name: "Đơn mới nhất" });
  expect(latest.className).toContain("col-span-full");
});
