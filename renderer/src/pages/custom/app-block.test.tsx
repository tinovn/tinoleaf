// React components of the host application (schema/v1 1.21): on a custom page, on a record page, in the quick-view
// drawer's infolist, and `layout: "full"`.
import { act, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { lazy, useState } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AppBlockProps, AppBlocks } from "../../app-blocks";
import { setPageReloaderForTests } from "../../lazy/chunk-loader";
import type { CustomPageAppBlock, InfolistRecord, Page } from "../../schema";
import { fixture, json, renderPanel, type Route } from "../../test-utils/render-panel";

const appPage = () => structuredClone(fixture("page.app")) as Page;

function defaultFrame(page: Page): Page {
  delete page.page.layout;
  return page;
}

const serve = (page: Page): Route => ({ url }) =>
  url.pathname === "/admin/_schema" && url.searchParams.get("page") === "shift-ops" ? json(page) : undefined;

function Inbox({ props, page }: AppBlockProps<{ view: string; can_reply: boolean }>) {
  return (
    <section aria-label="Hộp thư khách">
      {page.title}: {props.view}, {props.can_reply ? "được trả lời" : "chỉ xem"}
    </section>
  );
}

const open = (page: Page, blocks?: AppBlocks) => renderPanel("/admin/shift-ops", [serve(page)], undefined, { blocks });

const menuLink = () => screen.getByRole("link", { name: /^Đơn hàng/ });

describe("app block on a custom page", () => {
  beforeEach(() => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(console, "warn").mockImplementation(() => {});
  });

  it("draws the registered component with the server's props and the page", async () => {
    open(defaultFrame(appPage()), { "support.inbox": Inbox });
    const block = await screen.findByRole("region", { name: "Hộp thư khách" });
    expect(block.textContent).toBe("Hộp thư: waiting, được trả lời");
    expect(screen.getByRole("heading", { level: 1, name: "Hộp thư" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Nhắc bếp nhận đơn" })).toBeTruthy();
  });

  it("loads the code only when a page uses it, with a loading state meanwhile", async () => {
    let finish!: (module: { default: typeof Inbox }) => void;
    const load = vi.fn(() => new Promise<{ default: typeof Inbox }>((resolve) => (finish = resolve)));
    const { router } = renderPanel("/admin", [serve(appPage())], undefined, { blocks: { "support.inbox": lazy(load) } });
    await screen.findByRole("heading", { level: 1 });
    expect(load).not.toHaveBeenCalled();

    act(() => router.navigate("/admin/shift-ops"));
    await waitFor(() => expect(load).toHaveBeenCalledTimes(1));
    expect(screen.getByRole("status", { name: "Đang tải" })).toBeTruthy();
    await act(async () => finish({ default: Inbox }));
    expect(await screen.findByRole("region", { name: "Hộp thư khách" })).toBeTruthy();
    expect(screen.queryByRole("status", { name: "Đang tải" })).toBeNull();
  });

  it.each(["support.other", "constructor"])("draws the unsupported box for %s and keeps the page", async (component) => {
    const page = defaultFrame(appPage());
    (page.blocks![0] as CustomPageAppBlock).component = component;
    open(page, { "support.inbox": Inbox });
    expect(await screen.findByText(`Loại "${component}" chưa được hỗ trợ`)).toBeTruthy();
    expect(screen.getByRole("heading", { level: 1, name: "Hộp thư" })).toBeTruthy();
    expect(menuLink()).toBeTruthy();
  });

  it("draws the unsupported box in a bundle without blocks", async () => {
    open(appPage());
    expect(await screen.findByText('Loại "support.inbox" chưa được hỗ trợ')).toBeTruthy();
  });

  it("keeps the other blocks, the menu and the page when a component throws, and tries again", async () => {
    let broken = true;
    const Flaky = () => {
      if (broken) throw new Error("boom");
      return <p>Đã chạy lại</p>;
    };
    const page = defaultFrame(appPage());
    page.blocks!.push({ type: "app", id: "khac", component: "support.inbox", props: { view: "mine", can_reply: false } });
    (page.blocks![0] as CustomPageAppBlock).component = "support.flaky";
    open(page, { "support.flaky": Flaky, "support.inbox": Inbox });

    const alert = await screen.findByRole("alert");
    expect(within(alert).getByText("Không mở được phần này")).toBeTruthy();
    expect(screen.getByRole("region", { name: "Hộp thư khách" }).textContent).toContain("mine, chỉ xem");
    expect(menuLink()).toBeTruthy();

    broken = false;
    await userEvent.click(within(alert).getByRole("button", { name: "Thử lại" }));
    expect(await screen.findByText("Đã chạy lại")).toBeTruthy();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("offers a page reload when the component's code cannot be downloaded", async () => {
    const reload = vi.fn();
    setPageReloaderForTests(reload);
    try {
      open(appPage(), { "support.inbox": lazy(() => Promise.reject(new Error("404"))) });
      await userEvent.click(await screen.findByRole("button", { name: "Tải lại trang" }));
      expect(reload).toHaveBeenCalledTimes(1);
    } finally {
      setPageReloaderForTests(null);
    }
  });
});

describe('layout "full"', () => {
  it("fills the frame: no visible title, no header actions, one scroll container around the component", async () => {
    open(appPage(), { "support.inbox": Inbox });
    const block = await screen.findByRole("region", { name: "Hộp thư khách" });
    expect(screen.getByRole("heading", { level: 1, name: "Hộp thư" }).className).toBe("sr-only");
    expect(screen.queryByRole("button", { name: "Nhắc bếp nhận đơn" })).toBeNull();
    const slot = block.parentElement!;
    expect(slot.className).toContain("flex-1");
    expect(slot.className).toContain("overflow-auto");
    // Out of the padded flow of <main>: the frame's own scroller has nothing to scroll.
    expect(slot.parentElement!.className).toContain("absolute inset-0");
    // The shell's box keeps the frame's line and rounded corner visible.
    expect(slot.parentElement!.parentElement!.parentElement!.parentElement!.className).toContain("top-px left-px");
  });

  it("keeps the default frame inside a cluster drawn as a side column", async () => {
    const page = appPage();
    page.cluster = {
      slug: "ca",
      label: "Ca làm",
      sections: [{ items: [{ label: "Hộp thư", page: "shift-ops" }, { label: "Đơn", page: "orders" }] }],
    };
    open(page, { "support.inbox": Inbox });
    await screen.findByRole("region", { name: "Hộp thư khách" });
    expect(screen.getByRole("heading", { level: 1, name: "Hộp thư" }).className).not.toBe("sr-only");
    expect(screen.getByRole("navigation", { name: "Ca làm" })).toBeTruthy();
  });
});

describe("app entry on a record page", () => {
  const record = () => structuredClone(fixture("infolist-record.app")) as InfolistRecord;
  const viewPage = (label?: string) => {
    const page = structuredClone(fixture("page.shop-order-view")) as Page;
    page.infolist!.sections[0]!.entries.push({
      type: "app",
      name: "chung_tu",
      component: "payment.documents",
      ...(label ? { label } : {}),
    });
    return page;
  };
  const routes = (page: Page): Route[] => [
    ({ url }) => {
      if (url.pathname === "/admin/_schema") return json(page);
      if (url.pathname.startsWith("/admin/_infolist/orders/")) return json(record());
      return undefined;
    },
  ];
  function Documents({ props, page }: AppBlockProps<{ payment_id: string; can_upload: boolean }>) {
    const [opened] = useState(props.payment_id);
    return (
      <section aria-label="Chứng từ">
        {page.kind} {page.record_key} phiếu {opened} {props.can_upload ? "tải lên" : "chỉ xem"}
      </section>
    );
  }

  it("draws the component with _props of the entry, on the whole row, under its label", async () => {
    const page = viewPage("Chứng từ thanh toán");
    renderPanel("/admin/orders/1", routes(page), undefined, { blocks: { "payment.documents": Documents } });
    const block = await screen.findByRole("region", { name: "Chứng từ" });
    expect(block.textContent).toBe(`view ${page.page.record_key} phiếu 1 chỉ xem`);
    const row = block.closest("dd")!.parentElement!;
    expect(row.className).toMatch(/col-span-full|flex-col/);
    expect(row.querySelector("dt")!.textContent).toBe("Chứng từ thanh toán");
  });

  it("needs no label, and an unknown name leaves the other entries alone", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    renderPanel("/admin/orders/1", routes(viewPage()), undefined, { blocks: {} });
    const box = await screen.findByText('Loại "payment.documents" chưa được hỗ trợ');
    expect(box.closest("dd")!.parentElement!.querySelector("dt")!.className).toBe("sr-only");
    expect(screen.getAllByText("Lan Nguyễn").length).toBeGreaterThan(0);
  });
});
