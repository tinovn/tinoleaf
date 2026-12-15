import { screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import type { Page, StatsData, TableWidgetData } from "../../schema";
import { WidgetNode } from ".";
import { ctx, fixture, pending, renderWidget, serverAnswer, type WidgetAnswer } from "./test-helpers";

const widgets = fixture<Page>("page.shop-dashboard").widgets ?? [];
const stats = fixture<StatsData>("stats-data.shop");
const orders = fixture<TableWidgetData>("table-widget-data.shop-orders");

it("an unknown widget type shows the unsupported box and loads nothing", () => {
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  const { widget } = renderWidget(<WidgetNode widget={{ type: "gauge", id: "x" }} ctx={ctx} />, pending);
  expect(screen.getByText('Loại "gauge" chưa được hỗ trợ')).toBeTruthy();
  expect(widget).not.toHaveBeenCalled();
  warn.mockRestore();
});

it.each([
  ["stats", "tong-quan", "DH-1042"],
  ["table", "don-moi-nhat", "1.204"],
])("the %s widget failing leaves the other one showing its data", async (_, failing, shown) => {
  const answers: Record<string, WidgetAnswer> = {
    "tong-quan": () => Promise.resolve(stats),
    "don-moi-nhat": () => Promise.resolve(orders),
    [failing]: serverAnswer(500, { message: "boom" }),
  };
  renderWidget(
    <>
      {widgets.map((w) => (
        <WidgetNode key={w.id} widget={w} ctx={ctx} />
      ))}
    </>,
    (id) => answers[id]!(id),
  );
  expect(await screen.findByText(shown)).toBeTruthy();
  expect(await screen.findByText(ctx.text.widgetFailed)).toBeTruthy();
  expect(screen.getAllByText(ctx.text.widgetFailed)).toHaveLength(1);
});
