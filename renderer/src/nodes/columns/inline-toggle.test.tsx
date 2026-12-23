// The switch of a `toggle` column on a row that may be edited (schema/v1 1.22): on, off, busy, refused, not allowed,
// locked by the form, and no opening of the record.
import { createRequire } from "node:module";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import type { Page, Rows } from "../../schema";
import { fixture, json, renderPanel } from "../../test-utils/render-panel";

interface AxeRunner {
  run: (context: Element, options: Record<string, unknown>) => Promise<{ violations: Array<{ id: string }> }>;
}
const req = createRequire(import.meta.url);
const axe = createRequire(req.resolve("@axe-core/playwright"))("axe-core") as AxeRunner;

/** Rows 1 and 2 may be edited; the form locks `visible` on row 2, and row 3 may not be updated at all. */
function setUp(answer: (value: unknown) => Response | Promise<Response>) {
  const page = structuredClone(fixture("page.shop-products-inline-edit") as Page);
  const rows = structuredClone(fixture("rows.shop-products-inline-edit") as Rows);
  page.table!.columns.push({ type: "toggle", name: "visible", label: "Đang bán", editable: { kind: "toggle" } });
  for (const row of rows.data) row.visible = false;
  rows.data[0]!._can.editable_columns!.push("visible");
  const view = renderPanel("/admin/products", [
    (r) => (r.url.pathname === "/admin/_schema" && r.url.searchParams.get("page") === "products" ? json(page) : undefined),
    (r) => (r.url.pathname === "/admin/_rows/products" ? json(rows) : undefined),
    // The fake server awaits the route's answer, so a promise keeps the request open.
    (r) => (r.method === "PATCH" ? (answer((r.body as { value: unknown }).value) as Response) : undefined),
  ]);
  return { ...view, rows };
}

const switches = async () => {
  await screen.findByText("Bánh kem dâu 20 cm");
  return within(screen.getByRole("table", { name: "Danh sách sản phẩm" })).getAllByRole("switch");
};
const isOn = (el: Element) => el.getAttribute("aria-checked") === "true";

describe("InlineToggle", () => {
  it("turns on and off with one request each, without opening the record", async () => {
    const user = userEvent.setup();
    const { rows, sent } = setUp((value) => {
      rows.data[0]!.visible = value as boolean;
      return json({ key: "1" });
    });
    await switches();
    await user.click(screen.getByRole("switch", { name: "Đang bán" }));
    await screen.findByText("Đã cập nhật Đang bán");
    await waitFor(() => expect(isOn(screen.getByRole("switch", { name: "Đang bán" }))).toBe(true));
    await user.click(screen.getByRole("switch", { name: "Đang bán" }));
    await waitFor(() => expect(isOn(screen.getByRole("switch", { name: "Đang bán" }))).toBe(false));

    const patches = sent("PATCH", "_records/products/1/_cell").map((request) => request.body);
    expect(patches).toEqual([
      { column: "visible", value: true },
      { column: "visible", value: false },
    ]);
    expect(window.location.pathname).toBe("/admin/products");
  });

  it("is busy and ignores presses while it saves, and keeps the focus", async () => {
    const user = userEvent.setup();
    let finish: (response: Response) => void = () => {};
    const { rows, sent } = setUp(() => new Promise<Response>((resolve) => (finish = resolve)));
    await switches();
    const toggle = screen.getByRole("switch", { name: "Đang bán" });
    await user.click(toggle);
    expect([isOn(toggle), toggle.getAttribute("aria-busy"), toggle.getAttribute("aria-disabled")]).toEqual([true, "true", "true"]);
    await user.click(toggle);
    await user.keyboard(" ");
    expect(sent("PATCH", "_records/products/1/_cell")).toHaveLength(1);
    expect(document.activeElement).toBe(toggle);

    rows.data[0]!.visible = true;
    finish(json({ key: "1" }));
    await waitFor(() => expect(toggle.getAttribute("aria-busy")).toBeNull());
    expect(isOn(toggle)).toBe(true);
  });

  it.each([
    ["the message of the field", () => json({ message: "x", errors: { visible: ["Còn đơn chưa giao."] } }, 422), "Còn đơn chưa giao."],
    ["no permission", () => json({ message: "x" }, 403), "Tài khoản của bạn không được cập nhật trường này."],
    ["a broken server", () => json({ message: "x" }, 500), "Chưa cập nhật được. Thử lại sau ít phút."],
  ])("goes back and says why when the server refuses: %s", async (_, answer, message) => {
    const user = userEvent.setup();
    setUp(answer);
    await switches();
    await user.click(screen.getByRole("switch", { name: "Đang bán" }));
    await screen.findByText(message);
    const toggle = screen.getByRole("switch", { name: "Đang bán" });
    expect([isOn(toggle), toggle.getAttribute("aria-busy")]).toEqual([false, null]);
  });

  it("only shows the value on rows that are locked or may not be edited, and passes axe", async () => {
    const user = userEvent.setup();
    const { sent } = setUp(() => json({ key: "1" }));
    const all = await switches();
    const readOnly = screen.getAllByRole("switch", { name: "Đang bán: Không" }) as HTMLButtonElement[];
    expect(readOnly).toHaveLength(all.length - 1);
    for (const toggle of readOnly) expect(toggle.disabled).toBe(true);
    await user.click(readOnly[0]!);
    expect(sent("PATCH", "_records/products/1/_cell")).toHaveLength(0);

    const table = screen.getByRole("table", { name: "Danh sách sản phẩm" });
    const { violations } = await axe.run(table, { runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"] } });
    expect(violations.map((v) => v.id)).toEqual([]);
  });
});
