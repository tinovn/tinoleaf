import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it } from "vitest";
import { en } from "../../i18n/en";
import { vi as viText } from "../../i18n/vi";
import type { Row, Scalar, ToggleColumn } from "../../schema";
import type { CellContext } from "./cell-props";
import { ToggleCell } from "./toggle-cell";

const ctx: CellContext = { text: viText, locale: "vi", timezone: "Asia/Ho_Chi_Minh" };
const enCtx: CellContext = { text: en, locale: "en", timezone: "Asia/Ho_Chi_Minh" };
const row: Row = { _key: "1", _can: { update: true, delete: true } };
const column: ToggleColumn = { type: "toggle", name: "active", label: "Hiển thị" };

const draw = (value: Scalar | undefined, c: CellContext = ctx) =>
  render(<ToggleCell column={column} value={value} row={row} ctx={c} />).container;

it("shows an on value as a checked switch named with the column and Có", () => {
  draw(true);
  const toggle = screen.getByRole("switch", { name: "Hiển thị: Có" });
  expect(toggle.getAttribute("aria-checked")).toBe("true");
  expect((toggle as HTMLButtonElement).disabled).toBe(true);
});

it("shows an off value as an unchecked switch named with the column and Không", () => {
  draw(false);
  const toggle = screen.getByRole("switch", { name: "Hiển thị: Không" });
  expect(toggle.getAttribute("aria-checked")).toBe("false");
  expect((toggle as HTMLButtonElement).disabled).toBe(true);
});

it.each<Scalar>([true, 1, "true", "1"])("%j is on", (value) => {
  draw(value);
  expect(screen.getByRole("switch").getAttribute("aria-checked")).toBe("true");
});

it.each<Scalar>([false, 0, "false", "0", "yes"])("%j is off", (value) => {
  draw(value);
  expect(screen.getByRole("switch").getAttribute("aria-checked")).toBe("false");
});

it("names the state in the panel language", () => {
  draw(true, enCtx);
  expect(screen.getByRole("switch", { name: "Hiển thị: Yes" })).toBeTruthy();
});

it("only shows the value: a click changes nothing", () => {
  draw(false);
  const toggle = screen.getByRole("switch");
  fireEvent.click(toggle);
  expect(toggle.getAttribute("aria-checked")).toBe("false");
});

it("renders nothing for an empty value", () => {
  expect(draw(null).firstChild).toBeNull();
  expect(draw(undefined).firstChild).toBeNull();
  expect(draw("").firstChild).toBeNull();
  expect(screen.queryByRole("switch")).toBeNull();
});
