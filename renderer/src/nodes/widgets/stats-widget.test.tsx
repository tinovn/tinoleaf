import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it } from "vitest";
import { ApiError } from "../../api/errors";
import { retryAfterText } from "../../i18n";
import { en } from "../../i18n/en";
import type { StatsData, StatsWidget as StatsNode } from "../../schema";
import { StatsWidget } from "./stats-widget";
import { ctx, fixture, pending, renderWidget, serverAnswer, type WidgetAnswer } from "./test-helpers";

const widget: StatsNode = { type: "stats", id: "tong-quan" };
const data = fixture<StatsData>("stats-data.shop");
const ok: WidgetAnswer = () => Promise.resolve(data);
const reject = (error: ApiError): WidgetAnswer => () => Promise.reject(error);

it("draws one card per stat, formatted in the panel language", async () => {
  const { widget: api } = renderWidget(<StatsWidget widget={widget} ctx={ctx} />, ok);
  expect(await screen.findByText("128,4 tr")).toBeTruthy();
  expect(screen.getByText("Doanh thu tháng")).toBeTruthy();
  expect(screen.getByText("1.204")).toBeTruthy();
  expect(screen.getByText("86")).toBeTruthy();
  expect(screen.getByText("2,5%")).toBeTruthy();
  expect(screen.getByText("+12,1%")).toBeTruthy();
  expect(screen.getByText("so với tháng trước")).toBeTruthy();
  expect(screen.getByText("Cần xem")).toBeTruthy();
  expect(api).toHaveBeenCalledWith("tong-quan");
});

it("an English panel gets English numbers and compact money", async () => {
  renderWidget(<StatsWidget widget={widget} ctx={{ ...ctx, locale: "en", text: en }} />, ok);
  expect(await screen.findByText("₫128.4M")).toBeTruthy();
  expect(screen.getByText("1,204")).toBeTruthy();
});

it("the widget title, when set, heads the row", async () => {
  renderWidget(<StatsWidget widget={{ ...widget, title: "Tháng này" }} ctx={ctx} />, ok);
  expect(await screen.findByRole("heading", { name: "Tháng này" })).toBeTruthy();
});

it("while loading, skeleton cards sit in a busy wrapper", () => {
  const { container } = renderWidget(<StatsWidget widget={widget} ctx={ctx} />, pending);
  expect(container.querySelector('[aria-busy="true"]')).toBeTruthy();
  expect(screen.queryByText("Doanh thu tháng")).toBeNull();
});

it("a failed load shows renderer text, never the server's message, and Retry loads again", async () => {
  const user = userEvent.setup();
  const { widget: api } = renderWidget(
    <StatsWidget widget={widget} ctx={ctx} />,
    serverAnswer(500, { message: "SQLSTATE secret" }),
  );
  expect(await screen.findByText(ctx.text.widgetFailed)).toBeTruthy();
  expect(document.body.textContent).not.toContain("SQLSTATE");
  api.mockImplementation(ok);
  await user.click(screen.getByRole("button", { name: "Thử lại" }));
  expect(await screen.findByText("1.204")).toBeTruthy();
  expect(api).toHaveBeenCalledTimes(2);
});

it.each([
  ["forbidden", new ApiError("forbidden", { status: 403 }), ctx.text.forbiddenTitle],
  ["not found", new ApiError("not-found", { status: 404 }), ctx.text.notFoundTitle],
  ["throttled", new ApiError("throttled", { status: 429, retryAfter: 30 }), retryAfterText(ctx.text, 30)],
  ["network", new ApiError("network"), ctx.text.networkErrorText],
])("a %s error says so in renderer words", async (_, error, detail) => {
  renderWidget(<StatsWidget widget={widget} ctx={ctx} />, reject(error));
  expect(await screen.findByText(ctx.text.widgetFailed)).toBeTruthy();
  expect(screen.getByText(detail)).toBeTruthy();
});

it("draws nothing when the session ended (the app is leaving the page)", async () => {
  const { container, widget: api } = renderWidget(
    <StatsWidget widget={widget} ctx={ctx} />,
    reject(new ApiError("unauthenticated", { status: 401 })),
  );
  await waitFor(() => expect(container.firstChild).toBeNull());
  expect(api).toHaveBeenCalledTimes(1);
});

it("an answer without a stats list counts as a failed load", async () => {
  renderWidget(<StatsWidget widget={widget} ctx={ctx} />, () => Promise.resolve({ data: [] }));
  expect(await screen.findByText(ctx.text.widgetFailed)).toBeTruthy();
});

it("no stats: an empty card under the widget title", async () => {
  renderWidget(<StatsWidget widget={{ ...widget, title: "Tháng này" }} ctx={ctx} />, () =>
    Promise.resolve({ stats: [] }),
  );
  expect(await screen.findByText("Chưa có dữ liệu")).toBeTruthy();
  expect(screen.getByRole("heading", { name: "Tháng này" })).toBeTruthy();
});

it("fills height across states, keeps KPI cards top-aligned, and centers empty/error vertically", async () => {
  // Loading state stretches wrapper, KPI grid, and skeleton cards without centering.
  const loadingView = renderWidget(<StatsWidget widget={widget} ctx={ctx} />, pending);
  const loadingRoot = loadingView.container.firstElementChild;
  const loadingGrid = loadingRoot?.querySelector(".grid");
  expect(loadingRoot?.className).toContain("h-full");
  expect(loadingRoot?.className).toContain("flex-1");
  expect(loadingGrid?.className).toContain("flex-1");
  expect(loadingGrid?.firstElementChild?.className).toContain("h-full");
  expect(loadingView.container.querySelector(".justify-center")).toBeNull();
  loadingView.unmount();

  // Data state stretches wrapper, KPI grid, and KPI cards with top alignment.
  const dataView = renderWidget(<StatsWidget widget={widget} ctx={ctx} />, ok);
  expect(await screen.findByText("128,4 tr")).toBeTruthy();
  const dataRoot = dataView.container.firstElementChild;
  const dataGrid = dataRoot?.querySelector(".grid");
  expect(dataRoot?.className).toContain("h-full");
  expect(dataRoot?.className).toContain("flex-1");
  expect(dataGrid?.className).toContain("flex-1");
  expect(dataGrid?.firstElementChild?.className).toContain("h-full");
  expect(dataGrid?.firstElementChild?.className).toContain("justify-start!");
  expect(dataView.container.querySelector(".justify-center")).toBeNull();
  dataView.unmount();

  // Empty state stretches Card and centers EmptyState vertically.
  const emptyView = renderWidget(<StatsWidget widget={{ ...widget, title: "Tháng này" }} ctx={ctx} />, () =>
    Promise.resolve({ stats: [] }),
  );
  const emptyTitle = await screen.findByText(ctx.text.widgetEmpty);
  const emptyCenter = emptyTitle.closest(".justify-center");
  expect(emptyView.container.querySelector("section")?.className).toContain("h-full");
  expect(emptyView.container.querySelector("section")?.className).toContain("flex-1");
  expect(emptyCenter).toBeTruthy();
  expect(emptyCenter?.className).toContain("flex-col");
  expect(emptyCenter?.className).toContain("h-full");
  emptyView.unmount();

  // Error state stretches Card and centers ErrorState vertically.
  const errorView = renderWidget(<StatsWidget widget={widget} ctx={ctx} />, serverAnswer(500, { message: "err" }));
  const errorTitle = await screen.findByText(ctx.text.widgetFailed);
  const errorCenter = errorTitle.closest(".justify-center");
  expect(errorView.container.querySelector("section")?.className).toContain("h-full");
  expect(errorView.container.querySelector("section")?.className).toContain("flex-1");
  expect(errorCenter).toBeTruthy();
  expect(errorCenter?.className).toContain("flex-col");
  expect(errorCenter?.className).toContain("h-full");
});

it("renders Sparkline inside KPI cards with semantic hue colors and omits it when missing or fewer than 2 points", async () => {
  const sparkData = fixture<StatsData>("stats-data.shop-sparkline");
  const { container } = renderWidget(<StatsWidget widget={widget} ctx={ctx} />, () => Promise.resolve(sparkData));

  expect(await screen.findByText("Doanh thu kỳ này")).toBeTruthy();
  const sparkWraps = container.querySelectorAll('[data-kpi-sparkline="true"]');
  expect(sparkWraps).toHaveLength(2);
  expect(sparkWraps[0]?.querySelector("polyline.stroke-hue-green")).toBeTruthy();
  expect(sparkWraps[1]?.querySelector("polyline.stroke-hue-blue")).toBeTruthy();
});

it("does not render sparkline wrapper for legacy stats without sparkline points", async () => {
  const { container } = renderWidget(<StatsWidget widget={widget} ctx={ctx} />, ok);
  expect(await screen.findByText("Doanh thu tháng")).toBeTruthy();
  expect(container.querySelectorAll('[data-kpi-sparkline="true"]')).toHaveLength(0);
});
