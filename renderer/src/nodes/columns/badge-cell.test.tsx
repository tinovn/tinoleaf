import { render, screen } from "@testing-library/react";
import { expect, it } from "vitest";
import { vi as viText } from "../../i18n/vi";
import { TONE_CLASS, type Tone } from "../../tino-ui";
import type { BadgeColumn, Color, Row, Scalar } from "../../schema";
import { BadgeCell } from "./badge-cell";
import type { CellContext } from "./cell-props";

const ctx: CellContext = { text: viText, locale: "vi", timezone: "Asia/Ho_Chi_Minh" };
const row: Row = { _key: "1", _can: { update: true, delete: true } };
const column: BadgeColumn = {
  type: "badge",
  name: "status",
  label: "Trạng thái",
  options: [
    { value: "paid", label: "Đã thanh toán", color: "success" },
    { value: "pending", label: "Chờ xử lý", color: "warning" },
    { value: "failed", label: "Lỗi", color: "danger" },
    { value: "shipping", label: "Đang giao", color: "info" },
    { value: "draft", label: "Nháp", color: "neutral" },
    { value: "1", label: "Bật", color: "success" },
    { value: "html", label: "<img src=x onerror=alert(1)>", color: "info" },
  ],
};

const draw = (value: Scalar | undefined) =>
  render(<BadgeCell column={column} value={value} row={row} ctx={ctx} />).container;

it.each<[string, string, Color, Tone]>([
  ["paid", "Đã thanh toán", "success", "ok"],
  ["pending", "Chờ xử lý", "warning", "warn"],
  ["failed", "Lỗi", "danger", "bad"],
  ["shipping", "Đang giao", "info", "info"],
  ["draft", "Nháp", "neutral", "off"],
])("%s shows its label with the tone of %s", (value, label, _color, tone) => {
  draw(value);
  expect(screen.getByText(label).className).toContain(TONE_CLASS[tone]);
});

it("matches the option by the value as text", () => {
  draw(1);
  expect(screen.getByText("Bật").className).toContain(TONE_CLASS.ok);
});

it("shows a value with no option as sent, in a grey badge", () => {
  draw("archived");
  expect(screen.getByText("archived").className).toContain(TONE_CLASS.off);
});

it("server text stays text", () => {
  const container = draw("<b>x</b>");
  expect(container.querySelector("b")).toBeNull();
  expect(screen.getByText("<b>x</b>")).toBeTruthy();
  const label = draw("html");
  expect(label.querySelector("img")).toBeNull();
  expect(screen.getByText("<img src=x onerror=alert(1)>")).toBeTruthy();
});

it("renders nothing for an empty value", () => {
  expect(draw(null).firstChild).toBeNull();
  expect(draw(undefined).firstChild).toBeNull();
  expect(draw("").firstChild).toBeNull();
});

it("plain shows the label, or the value without an option, and no badge", () => {
  for (const [value, text] of [["paid", "Đã thanh toán"], ["archived", "archived"]]) {
    const { container } = render(<BadgeCell column={{ ...column, plain: true }} value={value} row={row} ctx={ctx} />);
    expect(container.textContent).toBe(text);
    expect(container.querySelector('[class*="rounded"]')).toBeNull();
  }
});
