// useRouter().refresh(): new data on the open page, without taking anything down.
import { act, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { describe, expect, it } from "vitest";
import type { AppBlockProps } from "../app-blocks";
import { useRouter } from "../router";
import type { InfolistRecord, Page, Rows } from "../schema";
import { fixture, json, renderPanel } from "../test-utils/render-panel";
import { refreshPage } from "./refresh-page";

/** A block with a tab, a draft, and a button that has just changed the record. */
function Assign({ props }: AppBlockProps<{ owner: string }>) {
  const router = useRouter();
  const [tab, setTab] = useState("one");
  const [done, setDone] = useState(false);
  return (
    <section aria-label="Phân công">
      <p>Người giao: {props.owner}</p>
      <button type="button" aria-pressed={tab === "two"} onClick={() => setTab("two")}>
        Thẻ hai
      </button>
      <input aria-label="Lời nhắn" />
      <button type="button" onClick={() => void router.refresh().then(() => setDone(true))}>
        Lưu
      </button>
      {done && <p>Đã lưu</p>}
    </section>
  );
}

describe("refresh", () => {
  it("does nothing when no panel is mounted", async () => {
    await expect(refreshPage()).resolves.toBeUndefined();
  });

  it("loads the record, its relations and the props again, and the block keeps its state", async () => {
    const user = userEvent.setup();
    let saved = false;
    const page = structuredClone(fixture("page.record-view")) as Page;
    // A section before the block that empties, and the side column with it.
    page.infolist!.sections.push(
      { title: "Ghi chú giao", entries: [{ type: "text", name: "driver_note", label: "Dặn dò" }] },
      { title: "Phân công", entries: [{ type: "app", name: "assign", component: "orders.assign" }] },
    );
    const record = (): InfolistRecord => {
      const answer = structuredClone(fixture("infolist-record.record-view")) as InfolistRecord;
      answer.data = { ...answer.data, driver_note: saved ? null : "Gọi trước", address: saved ? "9 Hàng Bông" : "12 Lê Lợi" };
      answer._props = { assign: { owner: saved ? "Minh" : "Hà" } };
      return answer;
    };
    const none: Rows = { current_page: 1, data: [], from: null, to: null, last_page: 1, per_page: 10, total: 0 };
    const { sent } = renderPanel(
      "/admin/orders/1",
      [
        ({ url }) => {
          if (url.pathname === "/admin/_schema" && url.searchParams.get("page") === "orders/1") return json(page);
          if (url.pathname === "/admin/_infolist/orders/1") return json(record());
          if (url.pathname.startsWith("/admin/_relations/orders/1/")) return json(none);
          return undefined;
        },
      ],
      undefined,
      { blocks: { "orders.assign": Assign } },
    );
    const block = await screen.findByRole("region", { name: "Phân công" });
    const inside = within(block);
    expect(screen.getByText("Gọi trước")).toBeTruthy();
    await user.click(inside.getByRole("button", { name: "Thẻ hai" }));
    await user.type(inside.getByRole("textbox", { name: "Lời nhắn" }), "Đang gõ");
    const relationCalls = sent("GET", "_relations/orders/1/same-customer/_rows").length;

    saved = true;
    await user.click(inside.getByRole("button", { name: "Lưu" }));
    await inside.findByText("Đã lưu");
    expect(screen.getByText("9 Hàng Bông")).toBeTruthy();
    expect(screen.queryByRole("heading", { name: "Ghi chú giao" })).toBeNull();
    expect(inside.getByText("Người giao: Minh")).toBeTruthy();
    expect(sent("GET", "_relations/orders/1/same-customer/_rows")).toHaveLength(relationCalls + 1);

    expect(screen.getByRole("region", { name: "Phân công" })).toBe(block);
    expect(inside.getByRole("button", { name: "Thẻ hai" }).getAttribute("aria-pressed")).toBe("true");
    expect(inside.getByRole<HTMLInputElement>("textbox", { name: "Lời nhắn" }).value).toBe("Đang gõ");
  });

  it("keeps the search and the rows of a list on screen until the new ones are there", async () => {
    let name = "Bánh kem";
    const rows = (): Rows => ({
      current_page: 1,
      data: [{ _key: "1", _can: { update: true, delete: true }, name }],
      from: 1,
      to: 1,
      last_page: 1,
      per_page: 25,
      total: 1,
    });
    const { router, sent } = renderPanel("/admin/products?q=kem", [
      ({ url }) => (url.pathname === "/admin/_schema" ? json(fixture("page.shop-products-list")) : undefined),
      ({ url }) => (url.pathname === "/admin/_rows/products" ? json(rows()) : undefined),
    ]);
    const cell = await screen.findByText("Bánh kem");
    name = "Bánh kem dâu";
    await act(async () => {
      const refreshed = router.refresh();
      expect(cell.isConnected).toBe(true);
      await refreshed;
    });
    expect(await screen.findByText("Bánh kem dâu")).toBeTruthy();
    expect(screen.getByRole<HTMLInputElement>("searchbox").value).toBe("kem");
    expect(sent("GET", "_rows/products").at(-1)!.url.searchParams.get("q")).toBe("kem");
  });

  it("works on a custom page", async () => {
    let waiting = "chờ 3";
    const page = structuredClone(fixture("page.app")) as Page;
    const { router, sent } = renderPanel(
      "/admin/shift-ops",
      [
        ({ url }) => {
          if (url.pathname !== "/admin/_schema" || url.searchParams.get("page") !== "shift-ops") return undefined;
          const block = page.blocks!.find((item) => item.type === "app")!;
          Object.assign(block, { component: "orders.assign", props: { owner: waiting } });
          return json(page);
        },
      ],
      undefined,
      { blocks: { "orders.assign": Assign } },
    );
    const block = await screen.findByRole("region", { name: "Phân công" });
    await userEvent.type(within(block).getByRole("textbox"), "Đang gõ");
    waiting = "chờ 2";
    await act(() => router.refresh());
    await waitFor(() => expect(within(block).getByText("Người giao: chờ 2")).toBeTruthy());
    expect(within(block).getByRole<HTMLInputElement>("textbox").value).toBe("Đang gõ");
    expect(sent("GET", "_schema").filter(({ url }) => url.searchParams.get("page") === "shift-ops")).toHaveLength(2);
  });
});
