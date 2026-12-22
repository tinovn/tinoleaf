import { describe, expect, it } from "vitest";
import { formatMoneyWords, MAX_MONEY_WORDS_AMOUNT } from "./vi-money-words";

describe("formatMoneyWords", () => {
  it("reads Vietnamese VND edge cases accurately", () => {
    expect(formatMoneyWords(0, "VND", "vi")).toBe("Không đồng");
    expect(formatMoneyWords(5, "VND", "vi")).toBe("Năm đồng");
    expect(formatMoneyWords(14, "VND", "vi")).toBe("Mười bốn đồng");
    expect(formatMoneyWords(15, "VND", "vi")).toBe("Mười lăm đồng");
    expect(formatMoneyWords(21, "VND", "vi")).toBe("Hai mươi mốt đồng");
    expect(formatMoneyWords(24, "VND", "vi")).toBe("Hai mươi tư đồng");
    expect(formatMoneyWords(25, "VND", "vi")).toBe("Hai mươi lăm đồng");
    expect(formatMoneyWords(104, "VND", "vi")).toBe("Một trăm lẻ bốn đồng");
    expect(formatMoneyWords(105, "VND", "vi")).toBe("Một trăm lẻ năm đồng");
    expect(formatMoneyWords(5_000, "VND", "vi")).toBe("Năm nghìn đồng");
    expect(formatMoneyWords(15_000, "VND", "vi")).toBe("Mười lăm nghìn đồng");
    expect(formatMoneyWords(24_000, "VND", "vi")).toBe("Hai mươi tư nghìn đồng");
    expect(formatMoneyWords(25_000, "VND", "vi")).toBe("Hai mươi lăm nghìn đồng");
    expect(formatMoneyWords(104_000, "VND", "vi")).toBe("Một trăm lẻ bốn nghìn đồng");
    expect(formatMoneyWords(505_000, "VND", "vi")).toBe("Năm trăm lẻ năm nghìn đồng");
    expect(formatMoneyWords(21_015_000, "VND", "vi")).toBe(
      "Hai mươi mốt triệu không trăm mười lăm nghìn đồng",
    );
    expect(formatMoneyWords(1_000_000_005, "VND", "vi")).toBe(
      "Một tỷ không trăm lẻ năm đồng",
    );
    expect(formatMoneyWords(1_000_000_000_000, "VND", "vi")).toBe("Một nghìn tỷ đồng");
    expect(formatMoneyWords(1_000_000_000_005, "VND", "vi")).toBe(
      "Một nghìn tỷ không trăm lẻ năm đồng",
    );
    expect(formatMoneyWords(MAX_MONEY_WORDS_AMOUNT, "VND", "vi")).toBe(
      "Chín trăm chín mươi chín nghìn chín trăm chín mươi chín tỷ chín trăm chín mươi chín triệu chín trăm chín mươi chín nghìn chín trăm chín mươi chín đồng",
    );
    expect(formatMoneyWords(-120_000, "VND", "vi")).toBe("Âm một trăm hai mươi nghìn đồng");
  });

  it("reads English amounts and minor-unit decimal currencies cleanly", () => {
    expect(formatMoneyWords(0, "VND", "en")).toBe("Zero VND");
    expect(formatMoneyWords(515_000, "VND", "en")).toBe("Five hundred fifteen thousand VND");
    expect(formatMoneyWords(-120_000, "VND", "en")).toBe("Minus one hundred twenty thousand VND");
    expect(formatMoneyWords(2000, "USD", "en", 2)).toBe("Twenty USD");
    expect(formatMoneyWords(1999, "USD", "en", 2)).toBe("Nineteen point nine nine USD");
    expect(formatMoneyWords(1999, "USD", "vi", 2)).toBe("Mười chín phẩy chín mươi chín USD");
    expect(formatMoneyWords(1905, "USD", "vi", 2)).toBe("Mười chín phẩy không năm USD");
  });

  it("returns empty string for unsafe floats or numbers above 999,999,999,999,999", () => {
    expect(formatMoneyWords(MAX_MONEY_WORDS_AMOUNT + 1, "VND", "vi")).toBe("");
    expect(formatMoneyWords(-MAX_MONEY_WORDS_AMOUNT - 1, "VND", "vi")).toBe("");
    expect(formatMoneyWords(Number.MAX_SAFE_INTEGER, "VND", "vi")).toBe("");
    expect(formatMoneyWords(12.5, "VND", "vi")).toBe("");
    expect(formatMoneyWords(Number.NaN, "VND", "vi")).toBe("");
    expect(formatMoneyWords(Number.POSITIVE_INFINITY, "VND", "vi")).toBe("");
  });
});
