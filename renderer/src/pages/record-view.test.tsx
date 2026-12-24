// The view page above and around the entries (schema/v1 1.23): tile, status, second line and facts of the record,
// relations as short lists or tabs, and nothing where there is no value.
import { createRequire } from "node:module";
import { resolve } from "node:path";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { lazy, useEffect, useState } from "react";
import { describe, expect, it, vi } from "vitest";
import type { AppBlockProps, AppBlocks } from "../app-blocks";
import { useRouter } from "../router";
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

function open(change: (page: Page, record: InfolistRecord) => void = () => {}, lists: Record<string, Rows> = {}, blocks: AppBlocks = {}) {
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
    ({ url }) => {
      if (url.pathname !== "/admin/_relation-counts/orders/1") return undefined;
      const names = (url.searchParams.get("relations") ?? "").split(",");
      return json({ counts: Object.fromEntries(names.map((name) => [name, rows[name]!.total])) });
    },
  ], undefined, { blocks });
}
function Messages({ props, page, setCount }: AppBlockProps<{ order: number; can_send: boolean }>) {
  const [text, setText] = useState("");
  useEffect(() => setCount?.(3), [setCount]);
  return (
    <section aria-label="Tin nhắn">
      {page.record_key}: {props.order}, {props.can_send ? "gửi được" : "chỉ xem"}
      <input aria-label="Nội dung" value={text} onChange={(event) => setText(event.target.value)} />
    </section>
  );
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
    // The note comes right after the value, which the strip puts on a line of its own.
    expect(facts.getByText("quá hạn 4 ngày").previousElementSibling?.hasAttribute("data-kpi-value")).toBe(true);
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

  it("draws no icon beside the title of a relation, in the overview or in its tab", async () => {
    const user = userEvent.setup();
    open((page) => {
      page.relations!.find((relation) => relation.name === "items")!.preview = 3;
    });
    const icon = (name: RegExp) => screen.getByRole("heading", { level: 2, name }).querySelector("svg");
    await card(/^Đơn khác của khách/);
    expect(icon(/^Đơn khác của khách/)).toBeNull();
    expect(icon(/^Món trong đơn/)).toBeNull();
    await user.click(screen.getByRole("tab", { name: /^Món trong đơn/ }));
    await card(/^Món trong đơn/);
    expect(icon(/^Món trong đơn/)).toBeNull();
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
    expect(within(tabs).getAllByRole("tab").map((tab) => tab.textContent)).toEqual(["Tổng quan", "Món trong đơn", "Trao đổi", "Nhật ký giao"]);
    await card(/^Giao hàng/);
    await user.click(within(tabs).getByRole("tab", { name: /^Món trong đơn/ }));
    expect(await screen.findByText("Bánh kem")).toBeTruthy();
    expect(screen.queryByRole("heading", { name: "Giao hàng" })).toBeNull();
    // The facts are part of the overview.
    expect(screen.queryByRole("region", { name: "Dữ kiện chính" })).toBeNull();
    await user.click(within(tabs).getByRole("tab", { name: "Tổng quan" }));
    expect(within(screen.getByRole("tabpanel")).getByRole("region", { name: "Dữ kiện chính" })).toBeTruthy();
  });

  it("draws a component of the app in a tab: loaded when opened, counted by itself, kept when left", async () => {
    const user = userEvent.setup();
    const load = vi.fn(async () => ({ default: Messages }));
    open(undefined, {}, { "orders.messages": lazy(load) });
    const tabs = within(await screen.findByRole("tablist", { name: "10482" }));
    await card(/^Giao hàng/);
    expect(load).not.toHaveBeenCalled();
    await user.click(tabs.getByRole("tab", { name: "Trao đổi" }));
    const block = await screen.findByRole("region", { name: "Tin nhắn" });
    expect(block.textContent).toBe("1: 1, gửi được");
    await waitFor(() => expect(tabs.getByRole("tab", { name: /^Trao đổi/ }).textContent).toBe("Trao đổi 3"));
    await user.type(screen.getByRole("textbox", { name: "Nội dung" }), "chào");
    await user.click(tabs.getByRole("tab", { name: /^Món trong đơn/ }));
    expect(screen.queryByRole("region", { name: "Tin nhắn" })).toBeNull();
    await user.click(tabs.getByRole("tab", { name: /^Trao đổi/ }));
    expect((screen.getByRole("textbox", { name: "Nội dung" }) as HTMLInputElement).value).toBe("chào");
    expect(load).toHaveBeenCalledTimes(1);
  });

  it("numbers the tabs in one request once the page stands, without loading their rows", async () => {
    const { sent } = open(undefined, { items: listed([], 23), history: listed([], 4) });
    const tabs = within(await screen.findByRole("tablist", { name: "10482" }));
    await waitFor(() =>
      expect(tabs.getAllByRole("tab").map((tab) => tab.textContent)).toEqual(["Tổng quan", "Món trong đơn 23", "Trao đổi", "Nhật ký giao 4"]),
    );
    expect(sent("GET", "_relation-counts/orders/1").map(({ url }) => url.searchParams.get("relations"))).toEqual(["items,history"]);
    expect(sent("GET", "_relations/orders/1/items/_rows")).toHaveLength(0);
  });

  it("asks for no numbers when the server does not count", async () => {
    const { sent } = open((page) => {
      delete page.relation_counts;
    });
    await card(/^Đơn khác của khách/);
    expect(sent("GET", "_relation-counts/orders/1")).toHaveLength(0);
  });

  it("previews the first rows of a tab in the overview and loads them once", async () => {
    const user = userEvent.setup();
    const items = ["Bánh kem", "Bánh mì", "Trà", "Nến"].map((name, at): Row => ({ _key: String(at + 1), _can: can, name, quantity: at + 2 }));
    const { sent } = open((page) => {
      page.relations!.find((relation) => relation.name === "items")!.preview = 3;
    }, { items: listed(items, 23) });
    const block = within(await card(/^Món trong đơn/));
    expect(await block.findByText("23 món")).toBeTruthy();
    const rows = block.getAllByRole("row").slice(1);
    expect(rows.map((row) => row.textContent)).toEqual(["Bánh kem2", "Bánh mì3", "Trà4"]);
    expect(within(rows[0]!).getByRole("link", { name: "Bánh kem" }).getAttribute("href")).toBe("/admin/items/1");
    const tabs = within(screen.getByRole("tablist", { name: "10482" }));
    await waitFor(() => expect(tabs.getByRole("tab", { name: /^Món trong đơn/ }).textContent).toBe("Món trong đơn 23"));
    expect(sent("GET", "_relation-counts/orders/1").map(({ url }) => url.searchParams.get("relations"))).toEqual(["history"]);

    await user.click(block.getByRole("button", { name: "Xem tất cả: Món trong đơn" }));
    expect(tabs.getByRole("tab", { name: /^Món trong đơn/ }).getAttribute("aria-selected")).toBe("true");
    expect(await screen.findByText("Nến")).toBeTruthy();
    expect(sent("GET", "_relations/orders/1/items/_rows")).toHaveLength(1);
  });

  it("loads the previewed rows again when the page was refreshed before the tab opened", async () => {
    const user = userEvent.setup();
    const Refresh = () => {
      const { refresh } = useRouter();
      return <button onClick={() => void refresh()}>Tải lại</button>;
    };
    const { sent } = open((page) => {
      page.relations!.find((relation) => relation.name === "items")!.preview = 3;
    }, {}, { "orders.messages": Refresh });
    expect(await within(await card(/^Món trong đơn/)).findByText("1 món")).toBeTruthy();
    const tabs = within(screen.getByRole("tablist", { name: "10482" }));
    await user.click(tabs.getByRole("tab", { name: "Trao đổi" }));
    await user.click(await screen.findByRole("button", { name: "Tải lại" }));
    await user.click(tabs.getByRole("tab", { name: /^Món trong đơn/ }));
    await waitFor(() => expect(sent("GET", "_relations/orders/1/items/_rows")).toHaveLength(2));
  });

  it("leaves out the preview of a relation without records with hide_empty", async () => {
    open((page) => {
      page.relations!.find((relation) => relation.name === "items")!.preview = 3;
    }, { items: listed([]) });
    await card(/^Giao hàng/);
    await waitFor(() => expect(screen.queryByRole("heading", { level: 2, name: /^Món trong đơn/ })).toBeNull());
  });

  it("needs only one component of the app to make tabs", async () => {
    open((page) => {
      delete page.relations;
    });
    const tabs = within(await screen.findByRole("tablist", { name: "10482" }));
    expect(tabs.getAllByRole("tab").map((tab) => tab.textContent)).toEqual(["Tổng quan", "Trao đổi"]);
  });

  it("does not draw a component that got no props", async () => {
    open((_, record) => {
      delete record._app_sections;
    });
    const tabs = within(await screen.findByRole("tablist", { name: "10482" }));
    expect(tabs.queryByRole("tab", { name: "Trao đổi" })).toBeNull();
  });

  it("keeps relations below the record without relation_tabs", async () => {
    open((page) => {
      delete page.infolist!.relation_tabs;
    }, {}, { "orders.messages": Messages });
    await card(/^Giao hàng/);
    const tabs = screen.getByRole("tablist", { name: "Bản ghi liên quan" });
    expect(within(tabs).getAllByRole("tab")).toHaveLength(2);
    expect(await screen.findByText("Bánh kem")).toBeTruthy();
    // A component of the app is a card with a heading.
    expect(within(await card(/^Trao đổi/)).getByRole("region", { name: "Tin nhắn" })).toBeTruthy();
    expect(screen.getByRole("region", { name: "Dữ kiện chính" })).toBeTruthy();
  });

  it("passes axe", async () => {
    const { container } = open();
    await screen.findByRole("link", { name: "10490" });
    const { violations } = await axe.run(container, { rules: { "color-contrast": { enabled: false } } });
    expect(violations.map(({ id }) => id)).toEqual([]);
  });
});
