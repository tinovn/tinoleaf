// The view page above and around the entries (schema/v1 1.23): tile, status, second line and facts of the record,
// relations as short lists or tabs, and nothing where there is no value.
import { createRequire } from "node:module";
import { resolve } from "node:path";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import type { InfolistRecord, Page, Row, Rows } from "../schema";
import { fixture, json, renderPanel } from "../test-utils/render-panel";

const req = createRequire(resolve(process.cwd(), "package.json"));
const axe = createRequire(req.resolve("@axe-core/playwright"))("axe-core") as {
  run(root: Element, options: object): Promise<{ violations: Array<{ id: string }> }>;
};

const listed = (data: Row[], total = data.length): Rows => ({
  current_page: 1,
  data,
  from: 1,
  to: data.length,
  last_page: Math.ceil(total / 10),
  per_page: 10,
  total,
});
const can = { view: true, update: true, delete: true };
const orders: Row[] = [
  { _key: "7", _can: can, _tile: { icon: "clipboard", hue: "blue" }, _notes: { code: { text: "còn 3 ngày", color: "warning" } }, code: "10490", total: 1250000, status: "ship" },
  { _key: "8", _can: { ...can, view: false }, code: "10491", total: 90000, status: "done" },
];

function open(change: (page: Page, record: InfolistRecord) => void = () => {}, lists: Record<string, Rows> = {}) {
  const page = fixture("page.record-view") as Page;
  const record = fixture("infolist-record.record-view") as InfolistRecord;
  change(page, record);
  const rows: Record<string, Rows> = {
    "same-customer": listed(orders),
    payments: listed([]),
    items: listed([{ _key: "1", _can: can, name: "Bánh kem", quantity: 2 }]),
    history: listed([]),
    ...lists,
  };
  return renderPanel("/admin/orders/1", [
    ({ url }) => (url.pathname === "/admin/_schema" && url.searchParams.get("page") === "orders/1" ? json(page) : undefined),
    ({ url }) => (url.pathname === "/admin/_infolist/orders/1" ? json(record) : undefined),
    ({ url }) => {
      const name = /^\/admin\/_relations\/orders\/1\/([^/]+)\/_rows$/.exec(url.pathname)?.[1];
      return name ? json(rows[name]) : undefined;
    },
  ]);
}
const card = async (name: RegExp) => (await screen.findByRole("heading", { level: 2, name })).closest("section")!;

describe("record page", () => {
  it("shows the status and the second line beside the name, and the facts with their notes", async () => {
    open();
    const title = await screen.findByRole("heading", { level: 1, name: "10482" });
    const header = title.parentElement!.parentElement!;
    await waitFor(() => expect(within(header).getByText("Đang giao")).toBeTruthy());
    expect(within(header).getByText("Lan Nguyễn · đặt ngày 14/12/2026")).toBeTruthy();
    const facts = within(screen.getByRole("region", { name: "Dữ kiện chính" }));
    expect(facts.getByText("450.000 đ")).toBeTruthy();
    expect(facts.getByText("20/12/2026")).toBeTruthy();
    expect(facts.getByText("quá hạn 4 ngày")).toBeTruthy();
  });

  it("leaves out entries without a value, and blocks with nothing left", async () => {
    open();
    await card(/^Giao hàng/);
    expect(screen.getByText("Địa chỉ")).toBeTruthy();
    expect(screen.queryByText("Ghi chú")).toBeNull();
    expect(screen.queryByText("Số hoá đơn")).toBeNull();
    // `false` is a value.
    expect(screen.getByText("Chưa thanh toán")).toBeTruthy();
    expect(screen.queryByRole("heading", { name: "Khiếu nại" })).toBeNull();
    // An empty short list goes too.
    await card(/^Đơn khác của khách/);
    await waitFor(() => expect(screen.queryByRole("heading", { name: /^Phiếu thu/ })).toBeNull());
  });

  it("keeps the dash and the empty blocks when hide_empty is not declared", async () => {
    open((page) => {
      delete page.infolist!.hide_empty;
    });
    await card(/^Khiếu nại/);
    expect(screen.getByText("Ghi chú")).toBeTruthy();
    expect(await within(await card(/^Phiếu thu/)).findByText("Chưa có phiếu thu")).toBeTruthy();
  });

  it("shows the panel's own text where there is no value, unless the entry has one", async () => {
    open((page) => {
      page.panel.empty_entry_text = "Chưa có";
      delete page.infolist!.hide_empty;
      const note = page.infolist!.sections.flatMap((section) => section.entries).find((entry) => entry.name === "note")!;
      Object.assign(note, { placeholder: "Không dặn gì" });
    });
    await card(/^Giao hàng/);
    expect(screen.getByText("Không dặn gì")).toBeTruthy();
    expect(screen.getAllByText("Chưa có").length).toBeGreaterThan(0);
    expect(screen.queryByText("—")).toBeNull();
  });

  it("lists a compact relation with its count, and opens a record the user may see", async () => {
    const user = userEvent.setup();
    const { router } = open();
    const list = within(await card(/^Đơn khác của khách 2/));
    const [first, second] = list.getAllByRole("listitem");
    expect(within(first!).getByText("còn 3 ngày")).toBeTruthy();
    expect(within(first!).getByText("1.250.000 đ")).toBeTruthy();
    expect(within(first!).getByText("Đang giao")).toBeTruthy();
    expect(within(second!).queryByRole("link")).toBeNull();
    await user.click(within(first!).getByRole("link", { name: "10490" }));
    expect(router.current()).toBe("/admin/orders/7");
  });

  it("asks for more rows when there are more", async () => {
    const user = userEvent.setup();
    const { sent } = open(undefined, { "same-customer": listed(orders, 13) });
    await user.click(await screen.findByRole("button", { name: "Xem thêm (còn 11)" }));
    await waitFor(() =>
      expect(sent("GET", "_relations/orders/1/same-customer/_rows").map(({ url }) => url.searchParams.get("per_page"))).toEqual(["10", "25"]),
    );
  });

  it("makes the other relations tabs after the record itself", async () => {
    const user = userEvent.setup();
    open();
    const tabs = await screen.findByRole("tablist", { name: "10482" });
    expect(within(tabs).getAllByRole("tab").map((tab) => tab.textContent)).toEqual(["Tổng quan", "Món trong đơn", "Nhật ký giao"]);
    await card(/^Giao hàng/);
    await user.click(within(tabs).getByRole("tab", { name: "Món trong đơn" }));
    expect(await screen.findByText("Bánh kem")).toBeTruthy();
    expect(screen.queryByRole("heading", { name: "Giao hàng" })).toBeNull();
    // The facts belong to the record, whatever the tab.
    expect(screen.getByRole("region", { name: "Dữ kiện chính" })).toBeTruthy();
  });

  it("keeps relations below the record without relation_tabs", async () => {
    open((page) => {
      delete page.infolist!.relation_tabs;
    });
    await card(/^Giao hàng/);
    const tabs = screen.getByRole("tablist", { name: "Bản ghi liên quan" });
    expect(within(tabs).getAllByRole("tab")).toHaveLength(2);
    expect(await screen.findByText("Bánh kem")).toBeTruthy();
  });

  it("passes axe", async () => {
    const { container } = open();
    await screen.findByRole("link", { name: "10490" });
    const { violations } = await axe.run(container, { rules: { "color-contrast": { enabled: false } } });
    expect(violations.map(({ id }) => id)).toEqual([]);
  });
});
