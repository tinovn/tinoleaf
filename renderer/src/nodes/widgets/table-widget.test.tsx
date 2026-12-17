import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it, vi } from "vitest";
import type { Page, TableWidget as TableNode, TableWidgetData } from "../../schema";
import { TableWidget } from "./table-widget";
import { ctx, fixture, pending, renderWidget, serverAnswer, type WidgetAnswer } from "./test-helpers";

const widget = fixture<Page>("page.shop-dashboard").widgets?.find((w) => w.id === "don-moi-nhat") as TableNode;
const data = fixture<TableWidgetData>("table-widget-data.shop-orders");
const ok: WidgetAnswer = () => Promise.resolve(data);
const rowOf = async (text: string) => (await screen.findByText(text)).closest("tr") as HTMLTableRowElement;

it("draws the rows with their cells under the widget title", async () => {
  const { widget: api } = renderWidget(<TableWidget widget={widget} ctx={ctx} />, ok);
  expect(await screen.findByText("DH-1042")).toBeTruthy();
  expect(screen.getByText("815.000 đ")).toBeTruthy();
  expect(screen.getByText("Chờ xác nhận")).toBeTruthy();
  expect(screen.getByRole("heading", { name: "Đơn mới nhất" })).toBeTruthy();
  expect(screen.getByRole("table", { name: "Đơn mới nhất" })).toBeTruthy();
  expect(api).toHaveBeenCalledWith("don-moi-nhat");
});

it("'Xem tất cả' goes to the list of the resource", async () => {
  renderWidget(<TableWidget widget={widget} ctx={ctx} />, ok);
  await screen.findByText("DH-1042");
  expect(screen.getByRole("link", { name: "Xem tất cả" }).getAttribute("href")).toBe("/admin/orders");
});

it("a row the user may update opens its edit page", async () => {
  const user = userEvent.setup();
  const { navigate } = renderWidget(<TableWidget widget={widget} ctx={ctx} />, ok);
  await user.click(await rowOf("DH-1042"));
  expect(navigate).toHaveBeenCalledWith("/admin/orders/1042/edit");
});

it("a row the user may not update opens nothing", async () => {
  const user = userEvent.setup();
  const locked = { data: data.data.map((row) => ({ ...row, _can: { ...row._can, update: false } })) };
  const { navigate } = renderWidget(<TableWidget widget={widget} ctx={ctx} />, () => Promise.resolve(locked));
  const row = await rowOf("DH-1042");
  await user.click(row);
  row.focus();
  await user.keyboard("{Enter}");
  expect(navigate).not.toHaveBeenCalled();
});

it("without a title the resource slug names the table", async () => {
  renderWidget(<TableWidget widget={{ ...widget, title: undefined }} ctx={ctx} />, ok);
  expect(await screen.findByRole("table", { name: "orders" })).toBeTruthy();
});

it("every row fits on one page, with no pager controls", async () => {
  const many = {
    data: Array.from({ length: 25 }, (_, i) => ({ ...data.data[0]!, _key: String(i), code: `DH-${i}` })),
  };
  renderWidget(<TableWidget widget={widget} ctx={ctx} />, () => Promise.resolve(many));
  expect(await screen.findByText("DH-24")).toBeTruthy();
  expect(screen.getByText("DH-0")).toBeTruthy();
  expect(screen.queryByRole("navigation")).toBeNull();
  expect(screen.queryByRole("button", { name: "Trang sau" })).toBeNull();
});

it("while loading, the card keeps its title and five skeleton rows in a busy wrapper", () => {
  const { container } = renderWidget(<TableWidget widget={widget} ctx={ctx} />, pending);
  expect(container.querySelector('[aria-busy="true"]')).toBeTruthy();
  expect(screen.getByRole("heading", { name: "Đơn mới nhất" })).toBeTruthy();
  const table = screen.getByRole("table", { name: "Đơn mới nhất" });
  expect(within(table).getAllByRole("row")).toHaveLength(1 + 5);
});

it("a failed load shows renderer text in the card, never the server's message, and Retry loads again", async () => {
  const user = userEvent.setup();
  const { widget: api } = renderWidget(
    <TableWidget widget={widget} ctx={ctx} />,
    serverAnswer(500, { message: "SQLSTATE secret" }),
  );
  expect(await screen.findByText(ctx.text.widgetFailed)).toBeTruthy();
  expect(screen.getByRole("heading", { name: "Đơn mới nhất" })).toBeTruthy();
  expect(document.body.textContent).not.toContain("SQLSTATE");
  api.mockImplementation(ok);
  await user.click(screen.getByRole("button", { name: "Thử lại" }));
  expect(await screen.findByText("DH-1042")).toBeTruthy();
  expect(api).toHaveBeenCalledTimes(2);
});

it("an answer without a data list counts as a failed load", async () => {
  renderWidget(<TableWidget widget={widget} ctx={ctx} />, () => Promise.resolve({ stats: [] }));
  expect(await screen.findByText(ctx.text.widgetFailed)).toBeTruthy();
});

it("no rows: an empty state in the card", async () => {
  renderWidget(<TableWidget widget={widget} ctx={ctx} />, () => Promise.resolve({ data: [] }));
  expect(await screen.findByText("Chưa có dữ liệu")).toBeTruthy();
  expect(screen.getByRole("heading", { name: "Đơn mới nhất" })).toBeTruthy();
});

it("a column of an unknown type is reported above the table, the rest still shows", async () => {
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  const sparkline = { type: "sparkline", name: "trend", label: "Xu hướng" };
  const columns = [...widget.columns, sparkline] as unknown as TableNode["columns"];
  renderWidget(<TableWidget widget={{ ...widget, columns }} ctx={ctx} />, ok);
  expect(await screen.findByText("DH-1042")).toBeTruthy();
  expect(screen.getByText('Loại "sparkline" chưa được hỗ trợ')).toBeTruthy();
  warn.mockRestore();
});

it("renders linked TextColumn cells from row._urls without triggering row navigation", async () => {
  const user = userEvent.setup();
  const stopJsdomNav = (e: MouseEvent) => e.preventDefault();
  const linkedWidget: TableNode = {
    ...widget,
    columns: widget.columns.map((c) =>
      c.type === "text" && c.name === "code" ? { ...c, link: "page" as const } : c,
    ) as TableNode["columns"],
  };
  const linkedData: TableWidgetData = {
    data: data.data.map((r) => ({ ...r, _urls: { code: `/admin/orders/${r._key}` } })),
  };
  const { navigate, container } = renderWidget(<TableWidget widget={linkedWidget} ctx={ctx} />, () =>
    Promise.resolve(linkedData),
  );
  container.addEventListener("click", stopJsdomNav);
  try {
    const link = await screen.findByRole("link", { name: "DH-1042" });
    expect(link.getAttribute("href")).toBe("/admin/orders/1042");
    await user.click(link);
    expect(navigate).not.toHaveBeenCalled();
  } finally {
    container.removeEventListener("click", stopJsdomNav);
  }
});

it("fills table card height across states, centers empty/error vertically, and keeps rows top-aligned", async () => {
  // Loading state stretches outer wrapper and table card without stretching table rows.
  const loadingView = renderWidget(<TableWidget widget={widget} ctx={ctx} />, pending);
  const loadingRoot = loadingView.container.firstElementChild;
  const loadingCard = loadingView.container.querySelector("section");
  expect(loadingRoot?.className).toContain("h-full");
  expect(loadingRoot?.className).toContain("flex-1");
  expect(loadingCard?.className).toContain("h-full");
  expect(loadingCard?.className).toContain("flex-1");
  expect(loadingCard?.className).not.toContain("[&_table]:h-full");
  expect(loadingView.container.querySelector(".justify-center")).toBeNull();
  loadingView.unmount();

  // Data rows stretch the card body wrapper and stay top-aligned (not centered).
  const dataView = renderWidget(<TableWidget widget={widget} ctx={ctx} />, ok);
  const firstCode = await screen.findByText("DH-1042");
  const dataCard = dataView.container.querySelector("section");
  expect(dataCard?.className).toContain("h-full");
  expect(dataCard?.className).toContain("flex-1");
  expect(dataCard?.className).toContain("[&>div:first-of-type]:flex-1");
  expect(dataCard?.className).not.toContain("[&_table]:h-full");
  expect(firstCode.closest(".justify-center")).toBeNull();
  dataView.unmount();

  // Empty state stretches table container and centers EmptyState vertically.
  const emptyView = renderWidget(<TableWidget widget={widget} ctx={ctx} />, () => Promise.resolve({ data: [] }));
  const emptyTitle = await screen.findByText(ctx.text.widgetEmpty);
  const emptyCard = emptyView.container.querySelector("section");
  const emptyCenter = emptyTitle.closest(".justify-center");
  expect(emptyCard?.className).toContain("h-full");
  expect(emptyCard?.className).toContain("[&_table]:h-full");
  expect(emptyCard?.className).toContain("[&_td]:align-middle");
  expect(emptyCenter).toBeTruthy();
  expect(emptyCenter?.className).toContain("flex-col");
  expect(emptyCenter?.className).toContain("h-full");
  emptyView.unmount();

  // Error state stretches table container and centers ErrorState vertically.
  const errorView = renderWidget(<TableWidget widget={widget} ctx={ctx} />, serverAnswer(500, { message: "err" }));
  const errorTitle = await screen.findByText(ctx.text.widgetFailed);
  const errorCard = errorView.container.querySelector("section");
  const errorCenter = errorTitle.closest(".justify-center");
  expect(errorCard?.className).toContain("h-full");
  expect(errorCard?.className).toContain("[&_table]:h-full");
  expect(errorCard?.className).toContain("[&_td]:align-middle");
  expect(errorCenter).toBeTruthy();
  expect(errorCenter?.className).toContain("flex-col");
  expect(errorCenter?.className).toContain("h-full");
});
