import { render } from "@testing-library/react";
import { expect, it } from "vitest";
import { en } from "../../i18n/en";
import { vi as viText } from "../../i18n/vi";
import type { NumberColumn, Row, Scalar } from "../../schema";
import type { CellContext } from "./cell-props";
import { NumberCell } from "./number-cell";

const ctx: CellContext = { text: viText, locale: "vi", timezone: "Asia/Ho_Chi_Minh" };
const enCtx: CellContext = { text: en, locale: "en", timezone: "Asia/Ho_Chi_Minh" };
const row: Row = { _key: "1", _can: { update: true, delete: true } };
const column: NumberColumn = { type: "number", name: "stock", label: "Tồn kho" };

const draw = (value: Scalar | undefined, col: NumberColumn = column, c: CellContext = ctx) =>
  render(<NumberCell column={col} value={value} row={row} ctx={c} />).container;

it("groups thousands by panel language", () => {
  expect(draw(1204).textContent).toBe("1.204");
  expect(draw(1204, column, enCtx).textContent).toBe("1,204");
});

it("keeps the column decimals", () => {
  expect(draw(3.14159, { ...column, decimals: 1 }).textContent).toBe("3,1");
  expect(draw(5, { ...column, decimals: 2 }).textContent).toBe("5,00");
  expect(draw(3.14159, { ...column, decimals: 1 }, enCtx).textContent).toBe("3.1");
});

it("puts the unit after a non-breaking space", () => {
  expect(draw(32, { ...column, suffix: "cái" }).textContent).toBe("32\u00a0cái");
  expect(draw(1204, { ...column, suffix: "cái" }).textContent).toBe("1.204\u00a0cái");
});

it("shows a value that is not a number as sent", () => {
  expect(draw("n/a", { ...column, suffix: "cái" }).textContent).toBe("n/a");
  expect(draw("<b>x</b>").querySelector("b")).toBeNull();
});

it("renders nothing for an empty value", () => {
  expect(draw(null).firstChild).toBeNull();
  expect(draw(undefined).firstChild).toBeNull();
  expect(draw("").firstChild).toBeNull();
});
