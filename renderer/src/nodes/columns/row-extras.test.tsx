// Second lines and icon tiles computed by the server (`_notes`, `_tile`, schema/v1 1.23).
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { vi as viText } from "../../i18n/vi";
import type { Column, Row } from "../../schema";
import { DataTable, TinoUIProvider } from "../../tino-ui";
import type { CellContext } from "./cell-props";
import { tableColumns } from "./index";

const ctx: CellContext = { text: viText, locale: "vi", timezone: "Asia/Ho_Chi_Minh" };
const can = { update: false, delete: false };

function draw(columns: Column[], rows: Row[]) {
  return render(
    <TinoUIProvider>
      <DataTable caption="Dịch vụ" columns={tableColumns(columns, ctx).columns} rows={rows} rowKey={(row) => row._key} bare />
    </TinoUIProvider>,
  ).container;
}

describe("row extras", () => {
  it("draws the note of a cell in its color, beside the description, and nothing without one", () => {
    draw(
      [
        { type: "text", name: "customer", label: "Khách", description: "company", note: true },
        { type: "date", name: "due", label: "Hạn", format: "date", note: true },
      ],
      [
        { _key: "1", _can: can, customer: "Hà", company: "Lộc Phát", due: "2026-12-27", _notes: { due: { text: "còn 3 ngày", color: "warning" }, customer: { text: "VIP" } } },
        { _key: "2", _can: can, customer: "Bảo", company: null, due: "2027-05-01" },
      ],
    );
    expect(screen.getByText("còn 3 ngày").className).toContain("text-warn");
    expect(screen.getByText("VIP").parentElement?.textContent).toBe("Lộc Phát · VIP");
    const second = screen.getAllByRole("row")[2]!;
    expect([...second.querySelectorAll("td")].map((cell) => cell.textContent)).toEqual(["Bảo", "01/05/2027"]);
  });

  it("puts the icon tile before the first cell, and leaves out an icon it does not know", () => {
    const column: Column = { type: "text", name: "name", label: "Tên", tile: true };
    const container = draw(
      [column],
      [
        { _key: "1", _can: can, name: "vps-01", _tile: { icon: "cube", hue: "blue" } },
        { _key: "2", _can: can, name: "la", _tile: { icon: "from-the-future" as "cube", hue: "red" } },
      ],
    );
    expect(container.querySelectorAll(".bg-hue-blue-bg svg")).toHaveLength(1);
    expect(container.querySelectorAll("tbody svg")).toHaveLength(1);
  });

  it("lets names give way in a tight table, and never codes or text with a button beside it", () => {
    const container = draw(
      [
        { type: "text", name: "name", label: "Tên", description: "sku" },
        { type: "text", name: "company", label: "Doanh nghiệp", link: "page" },
        { type: "text", name: "code", label: "Mã", mono: true },
        { type: "text", name: "phone", label: "Điện thoại", copyable: true },
      ],
      [{ _key: "1", _can: can, name: "Bánh kem", sku: "SKU-1", company: "Lộc Phát", code: "DH-1", phone: "0900000001", _urls: { company: "/admin/companies/1" } }],
    );
    const held = [...container.querySelectorAll<HTMLElement>("[data-natural]")];
    expect(held.map((cell) => [cell.dataset.natural, cell.title])).toEqual([["Bánh kem", "Bánh kem"], ["Lộc Phát", "Lộc Phát"]]);
    // The clamp of a link is inside it: around it, the focus ring would be cut off.
    expect(screen.getByRole("link", { name: "Lộc Phát" }).parentElement!.className).not.toMatch(/(^| )md:line-clamp-1/);
  });

  it("holds a text column open at the width it declares, with a tile, a code, or an empty cell too", () => {
    const row: Row = { _key: "1", _can: can, name: "Hà", email: "ha@example.com", code: "DH-1", _tile: { icon: "cube", hue: "blue" } };
    const container = draw(
      [
        { type: "text", name: "name", label: "Tên", description: "email", tile: true, min_width: 280 },
        { type: "text", name: "code", label: "Mã", mono: true, min_width: 120 },
        { type: "text", name: "company", label: "Doanh nghiệp" },
      ],
      [row, { ...row, _key: "2", code: null }],
    );
    const widths = [...container.querySelectorAll("tbody td")].map((cell) =>
      cell.querySelector<HTMLElement>('[class*="md:min-w-"]')?.style.getPropertyValue("--column-min-width"));
    expect(widths).toEqual(["280px", "120px", undefined, "280px", undefined, undefined]);
  });

  it("draws whichever column stands first as the name of the row, and leaves labels alone", () => {
    const text: Column = { type: "text", name: "company", label: "Doanh nghiệp", link: "page" };
    const date: Column = { type: "date", name: "at", label: "Ngày", format: "datetime", part: "date" };
    const number: Column = { type: "number", name: "count", label: "Số" };
    const badge: Column = { type: "badge", name: "state", label: "Loại", options: [{ value: "a", label: "Mới", color: "info" }] };
    const row: Row = { _key: "1", _can: can, company: "Lộc Phát", at: "2026-12-23T18:00:00Z", count: 7, state: "a", _urls: { company: "/admin/companies/1" } };
    const bold = (columns: Column[]) =>
      [...draw(columns, [row]).querySelectorAll("tbody td")].map((cell) => cell.querySelector(".font-semibold.text-ink") !== null);
    expect(bold([text, date, number])).toEqual([true, false, false]);
    expect(bold([date, number, text])).toEqual([true, false, false]);
    expect(bold([number, text, date])).toEqual([true, false, false]);
    expect(bold([badge, text])).toEqual([false, false]);
    expect(bold([{ ...badge, plain: true } as Column, text])).toEqual([true, false]);
  });
});
