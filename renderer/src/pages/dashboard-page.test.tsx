// Overview layout: `main` and `side` share a row only as neighbours; anything else takes the whole row.
// Period picker (1.14): syncs `?period=`, `?from=`, `?to=`, and `?compare=` with the URL and forwards them to `_widgets`.
import { fireEvent, screen, waitFor } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { StatsData, Widget } from "../schema";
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

describe("dashboard period picker", () => {
  const periodStats = fixture("stats-data.shop-period") as StatsData;

  function makePeriodRoutes(seenRequests: string[]): Route {
    return (req) => {
      if (req.url.pathname === "/admin/_schema") return json(fixture("page.shop-dashboard-period"));
      if (req.url.pathname === "/admin/_widgets/tong-quan") {
        seenRequests.push(`${req.url.pathname}${req.url.search}`);
        const compare = req.url.searchParams.get("compare");
        const period = req.url.searchParams.get("period") ?? "30d";
        const stats = periodStats.stats.map((item) => ({
          ...item,
          value: period === "7d" ? Math.round(item.value / 4) : item.value,
          ...(compare === "0" ? { previous_value: undefined, badge: undefined } : {}),
        }));
        return json({ stats });
      }
      if (req.url.pathname === "/admin/_widgets/don-moi-nhat") {
        seenRequests.push(`${req.url.pathname}${req.url.search}`);
        return json({ data: [] });
      }
      return undefined;
    };
  }

  it("switches presets, updates URL, toggles compare, and hides previous_value when compare is off", async () => {
    const seen: string[] = [];
    const { router } = renderPanel("/admin", [makePeriodRoutes(seen)]);

    expect(await screen.findByText("Kỳ trước: 114.540.000 đ")).toBeTruthy();
    expect(seen).toContain("/admin/_widgets/tong-quan?period=30d&compare=1");
    expect(seen).toContain("/admin/_widgets/don-moi-nhat?period=30d&compare=1");

    const sevenDayTab = screen.getByRole("tab", { name: "7 ngày" });
    fireEvent.click(sevenDayTab);

    await waitFor(() => {
      expect(router.current()).toBe("/admin?period=7d&compare=1");
    });
    await waitFor(() => {
      expect(seen).toContain("/admin/_widgets/tong-quan?period=7d&compare=1");
    });

    const compareSwitch = screen.getByRole("switch", { name: "So với kỳ trước" });
    expect(compareSwitch.getAttribute("aria-checked")).toBe("true");
    fireEvent.click(compareSwitch);

    await waitFor(() => {
      expect(router.current()).toBe("/admin?period=7d&compare=0");
    });
    await waitFor(() => {
      expect(screen.queryByText("Kỳ trước: 114.540.000 đ")).toBeNull();
    });
    expect(seen).toContain("/admin/_widgets/tong-quan?period=7d&compare=0");
  });

  it("restores custom period and compare state from the initial URL", async () => {
    const seen: string[] = [];
    renderPanel("/admin?period=custom&from=2026-12-01&to=2026-12-10&compare=1", [makePeriodRoutes(seen)]);

    expect(await screen.findByText("Kỳ trước: 114.540.000 đ")).toBeTruthy();
    expect(screen.getByRole("tab", { name: "Tùy chọn…" }).getAttribute("aria-selected")).toBe("true");
    expect(screen.getByRole("switch", { name: "So với kỳ trước" }).getAttribute("aria-checked")).toBe("true");
    expect(seen).toContain("/admin/_widgets/tong-quan?period=custom&from=2026-12-01&to=2026-12-10&compare=1");
  });

  it("updates URL when selecting custom period and entering a valid date range", async () => {
    const seen: string[] = [];
    const { router } = renderPanel("/admin?period=30d&compare=0", [makePeriodRoutes(seen)]);
    await screen.findByRole("tab", { name: "Tùy chọn…" });

    fireEvent.click(screen.getByRole("tab", { name: "Tùy chọn…" }));

    const fromInput = screen.getByLabelText("Từ ngày");
    const toInput = screen.getByLabelText("Đến ngày");
    fireEvent.change(fromInput, { target: { value: "01/12/2026" } });
    fireEvent.blur(fromInput);
    fireEvent.change(toInput, { target: { value: "15/12/2026" } });
    fireEvent.blur(toInput);

    await waitFor(() => {
      expect(router.current()).toBe("/admin?period=custom&from=2026-12-01&to=2026-12-15&compare=0");
    });
    await waitFor(() => {
      expect(seen).toContain("/admin/_widgets/tong-quan?period=custom&from=2026-12-01&to=2026-12-15&compare=0");
    });
  });
});
