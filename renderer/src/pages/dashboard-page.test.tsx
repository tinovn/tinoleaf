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

it("stretches paired main and side sections and inner cards while keeping full rows col-span-full", async () => {
  const paired: Route = (req) => {
    if (req.url.pathname === "/admin/_schema") return json(fixture("page.shop-dashboard-chart"));
    if (req.url.pathname === "/admin/_widgets/doanh-thu-ngay") return json(fixture("widget-data.chart-revenue"));
    return undefined;
  };
  renderPanel("/admin", [paired]);
  const chartSection = await screen.findByRole("region", { name: "Doanh thu theo ngày" });
  const tableSection = await screen.findByRole("region", { name: "Đơn mới nhất" });
  expect(await screen.findByText("140.570.000 đ")).toBeTruthy();
  expect(await screen.findByText("DH-1042")).toBeTruthy();

  const grid = chartSection.parentElement;
  expect(grid?.className).toContain("items-stretch");
  expect(grid?.className).not.toContain("items-start");

  const sections = Array.from(grid?.children ?? []);
  expect(sections).toHaveLength(3);
  // First widget (`stats`, span=full) keeps col-span-full.
  expect(sections[0]!.className).toContain("col-span-full");

  for (const section of [chartSection, tableSection]) {
    expect(section.className).not.toContain("col-span-full");
    expect(section.className).toContain("flex");
    expect(section.className).toContain("flex-col");
    expect(section.className).toContain("h-full");
  }

  const chartCard = chartSection.querySelector("section");
  expect(chartCard?.className).toContain("h-full");
  expect(chartCard?.className).toContain("flex-1");

  const tableCard = tableSection.querySelector("section");
  expect(tableCard?.className).toContain("h-full");
  expect(tableCard?.className).toContain("flex-1");
  expect(tableCard?.className).toContain("flex-col");
});
