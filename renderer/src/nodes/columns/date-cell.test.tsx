import { render } from "@testing-library/react";
import { expect, it } from "vitest";
import { en } from "../../i18n/en";
import { vi as viText } from "../../i18n/vi";
import type { DateColumn, Row, Scalar } from "../../schema";
import type { CellContext } from "./cell-props";
import { DateCell } from "./date-cell";

const ctx: CellContext = { text: viText, locale: "vi", timezone: "Asia/Ho_Chi_Minh" };
const enCtx: CellContext = { text: en, locale: "en", timezone: "Asia/Ho_Chi_Minh" };
const row: Row = { _key: "1", _can: { update: true, delete: true } };
const date: DateColumn = { type: "date", name: "due_on", label: "Hạn", format: "date" };
const datetime: DateColumn = { type: "date", name: "created_at", label: "Ngày tạo", format: "datetime" };

const draw = (value: Scalar | undefined, col: DateColumn = date, c: CellContext = ctx) =>
  render(<DateCell column={col} value={value} row={row} ctx={c} />).container;

it("shows a date as DD/MM/YYYY in a <time> element", () => {
  const container = draw("2026-12-14");
  const time = container.querySelector("time");
  expect(time?.textContent).toBe("14/12/2026");
  expect(time?.getAttribute("datetime")).toBe("2026-12-14");
  expect(draw("2026-12-14", date, enCtx).textContent).toBe("14 Dec 2026");
});

it("shows a date-time in the panel time zone", () => {
  const container = draw("2026-12-14T05:33:43Z", datetime);
  const time = container.querySelector("time");
  expect(time?.textContent).toBe("14/12/2026 12:33");
  expect(time?.getAttribute("datetime")).toBe("2026-12-14T05:33:43Z");
  expect(draw("2026-12-14T05:33:43Z", datetime, enCtx).textContent).toBe("14 Dec 2026, 12:33");
  expect(draw("2026-12-14T05:33:43Z", datetime, { ...ctx, timezone: "UTC" }).textContent).toBe("14/12/2026 05:33");
});

it("shows a value that is not a string as sent", () => {
  const container = draw(20261214);
  expect(container.textContent).toBe("20261214");
  expect(container.querySelector("time")).toBeNull();
});

it("server text stays text", () => {
  expect(draw("<b>x</b>", datetime).querySelector("b")).toBeNull();
});

it("renders nothing for an empty value", () => {
  expect(draw(null).firstChild).toBeNull();
  expect(draw(undefined).firstChild).toBeNull();
  expect(draw("").firstChild).toBeNull();
});

it("shows one part of a date-time, and the whole of it on hover when only the time is left", () => {
  const at = "2026-12-23T18:00:00Z";
  const day = draw(at, { ...datetime, part: "date" }).querySelector("time")!;
  expect([day.textContent, day.title, day.dateTime]).toEqual(["24/12/2026", "", at]);
  const clock = draw(at, { ...datetime, part: "time" }).querySelector("time")!;
  expect([clock.textContent, clock.title, clock.dateTime]).toEqual(["01:00", "24/12/2026 01:00", at]);
});
