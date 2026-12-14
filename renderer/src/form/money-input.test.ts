import { describe, expect, it } from "vitest";
import { joinMoney, meaningfulBefore, moneyAmount, moneyText, positionAfter, splitMoney } from "./money-input";

const vnd = (text: string, negative = false) => {
  const parts = splitMoney(text, "vi", 0, negative);
  return parts && { text: joinMoney(parts, "vi"), amount: moneyAmount(parts, 0) };
};

describe("splitMoney (VND, Vietnamese)", () => {
  it("empty is no amount, 0 is zero", () => {
    expect(vnd("")).toEqual({ text: "", amount: null });
    expect(vnd("0")).toEqual({ text: "0", amount: 0 });
    expect(vnd("000")).toEqual({ text: "0", amount: 0 });
  });

  it("groups typed digits and drops leading zeros", () => {
    expect(vnd("390000")).toEqual({ text: "390.000", amount: 390000 });
    expect(vnd("0390000")).toEqual({ text: "390.000", amount: 390000 });
  });

  it("understands pasted text with units, spaces and either group mark", () => {
    expect(vnd("390.000 đ")?.amount).toBe(390000);
    expect(vnd("390,000")?.amount).toBe(390000);
    expect(vnd(" 1 250 000 VND ")?.amount).toBe(1250000);
  });

  it("refuses an amount past Number.MAX_SAFE_INTEGER", () => {
    expect(vnd(String(Number.MAX_SAFE_INTEGER))?.amount).toBe(Number.MAX_SAFE_INTEGER);
    expect(vnd("9007199254740992")).toBeNull();
    expect(vnd("99999999999999999999")).toBeNull();
  });

  it("takes a minus sign only when negatives are allowed", () => {
    expect(vnd("-5000")).toBeNull();
    expect(vnd("-5000", true)).toEqual({ text: "-5.000", amount: -5000 });
    expect(vnd("-", true)).toEqual({ text: "-", amount: null });
  });
});

describe("currencies with decimals", () => {
  it("reads the language's decimal mark and keeps what is being typed", () => {
    const vi = splitMoney("19,9", "vi", 2, false)!;
    expect(joinMoney(vi, "vi")).toBe("19,9");
    expect(moneyAmount(vi, 2)).toBe(1990);
    const en = splitMoney("1,234.5", "en", 2, false)!;
    expect(joinMoney(en, "en")).toBe("1,234.5");
    expect(moneyAmount(en, 2)).toBe(123450);
    expect(joinMoney(splitMoney("12,", "vi", 2, false)!, "vi")).toBe("12,");
  });

  it("refuses two decimal marks or more decimals than the currency has", () => {
    expect(splitMoney("1,2,3", "vi", 2, false)).toBeNull();
    expect(splitMoney("1,234", "vi", 2, false)).toBeNull();
  });
});

describe("moneyText", () => {
  it("shows a saved amount in the panel language", () => {
    expect(moneyText(null, "vi", 0)).toBe("");
    expect(moneyText(39000000, "vi", 0)).toBe("39.000.000");
    expect(moneyText(39000000, "en", 0)).toBe("39,000,000");
    expect(moneyText(1999, "vi", 2)).toBe("19,99");
    expect(moneyText(5, "en", 2)).toBe("0.05");
    expect(moneyText(-1500, "vi", 0)).toBe("-1.500");
  });
});

describe("caret helpers", () => {
  it("finds the same digit after regrouping", () => {
    // "39.000|0" (caret after five digits) regroups to "390.000": the caret goes after five digits, "390.00|0".
    const raw = "39.0000";
    const count = meaningfulBefore(raw, 6, "vi");
    expect(count).toBe(5);
    expect(positionAfter("390.000", count, "vi")).toBe(6);
    expect(positionAfter("390.000", 0, "vi")).toBe(0);
    expect(positionAfter("390.000", 99, "vi")).toBe(7);
  });
});
