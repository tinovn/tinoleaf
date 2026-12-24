// Sections and facts about another record, colored values, the main button of the view page, and record actions that
// open another site (schema/v1 1.23).
import { screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { CustomAction, InfolistRecord, Page } from "../schema";
import { fixture, json, renderPanel } from "../test-utils/render-panel";

const DEBT = "customer_id.Customer.debt";

function open(change: (page: Page, record: InfolistRecord) => void = () => {}) {
  const page = fixture("page.record-view") as Page;
  const record = fixture("infolist-record.record-view") as InfolistRecord;
  delete page.relations;
  change(page, record);
  return renderPanel("/admin/orders/1", [
    ({ url }) => (url.pathname === "/admin/_schema" && url.searchParams.get("page") === "orders/1" ? json(page) : undefined),
    ({ url }) => (url.pathname === "/admin/_infolist/orders/1" ? json(record) : undefined),
  ]);
}
const customer = async () =>
  within((await screen.findByRole("heading", { level: 2, name: "Khách hàng" })).closest("section")!);
const facts = () => within(screen.getByRole("region", { name: "Dữ kiện chính" }));
const action = (over: Partial<CustomAction>): CustomAction => ({ type: "custom", name: "a", label: "Nhắn khách", ...over });

describe("section about another record", () => {
  it("opens with the record, links to it, and draws its entries by their type", async () => {
    const { router } = open();
    const section = await customer();
    expect(section.getByText("LN").closest("[aria-hidden]")).toBeTruthy();
    expect(section.getByText("Lan Nguyễn")).toBeTruthy();
    expect(section.getByText("lan@example.com")).toBeTruthy();
    expect(section.getByText("090***0001")).toBeTruthy();
    expect(section.getByText("14/03/2021")).toBeTruthy();
    expect(section.getByText("1.250.000 đ").closest(".text-bad")).toBeTruthy();
    const link = section.getByRole("link", { name: "Mở hồ sơ" });
    expect(link.getAttribute("href")).toBe("/admin/customers/7");
    link.click();
    await waitFor(() => expect(router.current()).toBe("/admin/customers/7"));
  });

  it("leaves a link to a page outside the panel to the browser", async () => {
    const { router } = open((_, record) => {
      record._sections!.s2!.url = "/stock/7";
    });
    const link = (await customer()).getByRole("link", { name: "Mở hồ sơ" });
    let prevented: boolean | null = null;
    const stop = (event: MouseEvent) => {
      prevented = event.defaultPrevented;
      event.preventDefault();
    };
    window.addEventListener("click", stop);
    link.click();
    window.removeEventListener("click", stop);
    expect(prevented).toBe(false);
    expect(router.current()).toBe("/admin/orders/1");
  });

  it("is not drawn, nor are its facts, when the server leaves it out", async () => {
    open((page, record) => {
      delete page.infolist!.hide_empty;
      delete record._sections;
      for (const name of Object.keys(record.data)) if (name.startsWith("customer_id.")) delete record.data[name];
    });
    await screen.findByRole("heading", { level: 2, name: "Giao hàng" });
    expect(screen.queryByRole("heading", { name: "Khách hàng" })).toBeNull();
    expect(screen.queryByText("Còn nợ")).toBeNull();
    expect(facts().queryByText("Khách đã trả")).toBeNull();
    expect(facts().getByText("Giá trị")).toBeTruthy();
  });

  it("stays with hide_empty while it has someone to show, and an unsafe address is no link", async () => {
    open((_, record) => {
      for (const name of Object.keys(record.data)) if (name.startsWith("customer_id.")) record.data[name] = null;
      record._sections!.s2!.url = "https://evil.test/x";
    });
    const section = await customer();
    expect(section.getByText("Lan Nguyễn")).toBeTruthy();
    expect(section.queryByText("Còn nợ")).toBeNull();
    expect(section.queryByRole("link")).toBeNull();
  });

  it("draws a fact with its note, and no color on a value that is not there", async () => {
    open((page, record) => {
      delete page.infolist!.hide_empty;
      record.data[DEBT] = null;
    });
    const section = await customer();
    expect(facts().getByText("28.750.000 đ")).toBeTruthy();
    expect(facts().getByText("23 lần từ 01/2025")).toBeTruthy();
    expect(section.getByText("—").closest(".text-bad")).toBeNull();
  });
});

describe("buttons of the view page", () => {
  const button = async (name: string | RegExp) => screen.findByRole("button", { name });

  it("makes the first green action the main button when there is no Edit button", async () => {
    open((page) => {
      page.page.can.update = false;
      page.actions = [action({ color: "success" }), action({ name: "b", label: "Gia hạn", color: "success" })];
    });
    const main = await button("Nhắn khách");
    const second = await button("Gia hạn");
    expect(main.className).not.toBe(second.className);
    expect(main.className).toContain("bg-brand");
  });

  it("keeps the green action beside Edit as it was", async () => {
    open((page) => {
      page.actions = [action({ color: "success" }), action({ name: "b", label: "Gia hạn" })];
    });
    expect((await button("Nhắn khách")).className).toBe((await button("Gia hạn")).className);
    expect((await screen.findByRole("link", { name: "Sửa" })).className).toContain("bg-brand");
  });

  it("opens another site in a new tab only for an action that says so, over https", async () => {
    const link = { link: true as const, new_tab: true as const };
    open((page) => {
      page.actions = [
        action({ ...link, name: "ok", label: "Trang ngoài", external: true, url: "https://example.com/a" }),
        action({ ...link, name: "http", label: "Không mã hoá", external: true, url: "http://example.com/a" }),
        action({ ...link, name: "path", label: "Đường dẫn", external: true, url: "/admin" }),
        action({ ...link, name: "plain", label: "Không khai", url: "https://example.com/a" }),
      ];
    });
    const outside = await screen.findByRole("link", { name: /^Trang ngoài/ });
    expect(outside.getAttribute("href")).toBe("https://example.com/a");
    expect(outside.getAttribute("target")).toBe("_blank");
    expect(outside.getAttribute("rel")).toBe("noopener noreferrer");
    for (const name of [/Không mã hoá/, /Đường dẫn/, /Không khai/]) {
      expect(screen.queryByRole("link", { name })).toBeNull();
    }
  });
});
