import { describe, expect, it } from "vitest";
import { formatDate, formatDateTime, formatMoney, formatMoneyCompact, formatNumber, formatPercent } from "./format";

const NBSP = "\u00a0";

describe("formatNumber", () => {
  it("groups thousands by panel language", () => {
    expect(formatNumber(1204, "vi")).toBe("1.204");
    expect(formatNumber(1204, "en")).toBe("1,204");
    expect(formatNumber(1234567, "vi")).toBe("1.234.567");
  });

  it("keeps exactly the given decimals", () => {
    expect(formatNumber(3.14159, "vi", 1)).toBe("3,1");
    expect(formatNumber(3.14159, "en", 1)).toBe("3.1");
    expect(formatNumber(5, "vi", 2)).toBe("5,00");
    expect(formatNumber(1204.5, "vi", 0)).toBe("1.205");
  });

  it("shows up to two decimals when none are given", () => {
    expect(formatNumber(99.2, "vi")).toBe("99,2");
    expect(formatNumber(1.23456, "vi")).toBe("1,23");
    expect(formatNumber(32, "vi")).toBe("32");
  });
});

describe("formatMoney", () => {
  it("shows VND with đ in Vietnamese and VND in English, after a non-breaking space", () => {
    expect(formatMoney(390000, "VND", "vi")).toBe(`390.000${NBSP}đ`);
    expect(formatMoney(390000, "VND", "en")).toBe("₫390,000");
  });

  it("reads the amount in the smallest unit", () => {
    expect(formatMoney(1999, "USD", "en", 2)).toBe("$19.99");
    expect(formatMoney(100, "USD", "en", 2)).toBe("$1.00");
  });
});

describe("formatDate", () => {
  it("shows a plain date without any time zone shift", () => {
    expect(formatDate("2026-12-14", "vi")).toBe("14/12/2026");
    expect(formatDate("2026-12-14", "en")).toBe("14 Dec 2026");
    expect(formatDate("2026-01-01", "en")).toBe("1 Jan 2026");
  });

  it("shows a value that is not YYYY-MM-DD as sent", () => {
    expect(formatDate("14-12-2026", "vi")).toBe("14-12-2026");
  });
});

describe("formatDateTime", () => {
  it("shows the moment in the panel time zone", () => {
    expect(formatDateTime("2026-12-14T05:33:43Z", "vi", "Asia/Ho_Chi_Minh")).toBe("14/12/2026 12:33");
    expect(formatDateTime("2026-12-14T05:33:43Z", "en", "Asia/Ho_Chi_Minh")).toBe("14 Dec 2026, 12:33");
    expect(formatDateTime("2026-12-14T05:33:43Z", "vi", "UTC")).toBe("14/12/2026 05:33");
  });

  it("reads the offset of the value and moves to the next day when the zone says so", () => {
    expect(formatDateTime("2026-12-14T23:30:00+07:00", "vi", "UTC")).toBe("14/12/2026 16:30");
    expect(formatDateTime("2026-12-14T20:00:00Z", "vi", "Asia/Ho_Chi_Minh")).toBe("15/12/2026 03:00");
  });

  it("shows only the date or the time, by the panel's clock", () => {
    const at = "2026-12-23T18:00:00Z";
    expect(formatDateTime(at, "vi", "Asia/Ho_Chi_Minh", "date")).toBe("24/12/2026");
    expect(formatDateTime(at, "en", "Asia/Ho_Chi_Minh", "date")).toBe("24 Dec 2026");
    expect(formatDateTime(at, "vi", "Asia/Ho_Chi_Minh", "time")).toBe("01:00");
    expect(formatDateTime(at, "vi", "UTC", "date")).toBe("23/12/2026");
  });

  it("shows midnight as 00", () => {
    expect(formatDateTime("2026-12-14T17:00:00Z", "vi", "Asia/Ho_Chi_Minh")).toBe("15/12/2026 00:00");
  });

  it("reads a date-time without offset as UTC, not the browser zone", () => {
    expect(formatDateTime("2026-12-14T05:33:43", "vi", "Asia/Ho_Chi_Minh")).toBe("14/12/2026 12:33");
  });

  it("shows an unparseable value as sent", () => {
    expect(formatDateTime("not a date", "vi", "Asia/Ho_Chi_Minh")).toBe("not a date");
  });
});

describe("formatMoneyCompact", () => {
  it("shortens large VND in Vietnamese: tr and tỷ, no trailing ,0", () => {
    expect(formatMoneyCompact(128_400_000, "VND", "vi")).toBe("128,4 tr");
    expect(formatMoneyCompact(5_000_000, "VND", "vi")).toBe("5 tr");
    expect(formatMoneyCompact(2_350_000_000, "VND", "vi")).toBe("2,4 tỷ");
    expect(formatMoneyCompact(390_000, "VND", "vi")).toBe("390.000 đ");
  });

  it("uses Intl compact notation in English, the full amount below a million", () => {
    expect(formatMoneyCompact(128_400_000, "VND", "en")).toBe("₫128.4M");
    expect(formatMoneyCompact(390_000, "VND", "en")).toBe(formatMoney(390_000, "VND", "en"));
  });
});

describe("formatPercent", () => {
  it("writes points with the language's decimal mark", () => {
    expect(formatPercent(2.5, "vi", 1)).toBe("2,5%");
    expect(formatPercent(2.5, "en", 1)).toBe("2.5%");
  });
});
