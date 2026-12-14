import { render } from "@testing-library/react";
import { expect, it } from "vitest";
import { en } from "../../i18n/en";
import { vi as viText } from "../../i18n/vi";
import type { MoneyColumn, Row, Scalar } from "../../schema";
import type { CellContext } from "./cell-props";
import { MoneyCell } from "./money-cell";

const ctx: CellContext = { text: viText, locale: "vi", timezone: "Asia/Ho_Chi_Minh" };
const enCtx: CellContext = { text: en, locale: "en", timezone: "Asia/Ho_Chi_Minh" };
const row: Row = { _key: "1", _can: { update: true, delete: true } };
const vnd: MoneyColumn = { type: "money", name: "price", label: "Giá", currency: "VND" };
const usd: MoneyColumn = { type: "money", name: "price_usd", label: "Giá USD", currency: "USD", decimals: 2 };

const draw = (value: Scalar | undefined, col: MoneyColumn = vnd, c: CellContext = ctx) =>
  render(<MoneyCell column={col} value={value} row={row} ctx={c} />).container;

it("shows VND with đ after a non-breaking space, ₫ first in English", () => {
  expect(draw(390000).textContent).toBe("390.000\u00a0đ");
  expect(draw(390000, vnd, enCtx).textContent).toBe("₫390,000");
});

it("reads the amount in the smallest unit", () => {
  expect(draw(1999, usd, enCtx).textContent).toBe("$19.99");
});

it("shows a value that is not a number as sent", () => {
  expect(draw("free").textContent).toBe("free");
  expect(draw("<b>x</b>").querySelector("b")).toBeNull();
});

it("renders nothing for an empty value", () => {
  expect(draw(null).firstChild).toBeNull();
  expect(draw(undefined).firstChild).toBeNull();
  expect(draw("").firstChild).toBeNull();
});
