import { describe, expect, it } from "vitest";
import { vi as text } from "../i18n/vi";
import type { Field, FieldCondition, FieldValue } from "../schema";
import { checkField } from "./client-rules";
import { evaluateCondition, isFieldDisabled } from "./field-condition";
import { payloadOf } from "./use-form-state";

describe("evaluateCondition (FieldCondition operators)", () => {
  it("eq: strict JSON scalar comparison for string, number, and boolean", () => {
    const eqBool: FieldCondition = { field: "on_sale", op: "eq", value: false };
    expect(evaluateCondition(eqBool, { on_sale: false })).toBe(true);
    expect(evaluateCondition(eqBool, { on_sale: true })).toBe(false);
    expect(evaluateCondition(eqBool, { on_sale: null })).toBe(false);
    expect(evaluateCondition(eqBool, {})).toBe(false);

    const eqNum: FieldCondition = { field: "weight", op: "eq", value: 0 };
    expect(evaluateCondition(eqNum, { weight: 0 })).toBe(true);
    expect(evaluateCondition(eqNum, { weight: 10 })).toBe(false);
    expect(evaluateCondition(eqNum, { weight: "0" })).toBe(false);
    expect(evaluateCondition(eqNum, { weight: false })).toBe(false);

    const eqStr: FieldCondition = { field: "status", op: "eq", value: "archived" };
    expect(evaluateCondition(eqStr, { status: "archived" })).toBe(true);
    expect(evaluateCondition(eqStr, { status: "active" })).toBe(false);
    expect(evaluateCondition(eqStr, { status: ["archived"] })).toBe(false);
  });

  it("neq: true when value differs, including null or mismatched JSON type", () => {
    const neqStr: FieldCondition = { field: "status", op: "neq", value: "archived" };
    expect(evaluateCondition(neqStr, { status: "active" })).toBe(true);
    expect(evaluateCondition(neqStr, { status: null })).toBe(true);
    expect(evaluateCondition(neqStr, { status: "archived" })).toBe(false);

    const neqNum: FieldCondition = { field: "stock", op: "neq", value: 0 };
    expect(evaluateCondition(neqNum, { stock: 5 })).toBe(true);
    expect(evaluateCondition(neqNum, { stock: "0" })).toBe(true);
    expect(evaluateCondition(neqNum, { stock: 0 })).toBe(false);
  });

  it("in and not_in: strict JSON scalar membership", () => {
    const inCond: FieldCondition = { field: "status", op: "in", values: ["archived", "hidden"] };
    expect(evaluateCondition(inCond, { status: "archived" })).toBe(true);
    expect(evaluateCondition(inCond, { status: "hidden" })).toBe(true);
    expect(evaluateCondition(inCond, { status: "active" })).toBe(false);
    expect(evaluateCondition(inCond, { status: null })).toBe(false);
    expect(evaluateCondition(inCond, { status: ["archived"] })).toBe(false);

    const notInCond: FieldCondition = { field: "status", op: "not_in", values: ["archived", "hidden"] };
    expect(evaluateCondition(notInCond, { status: "active" })).toBe(true);
    expect(evaluateCondition(notInCond, { status: null })).toBe(true);
    expect(evaluateCondition(notInCond, {})).toBe(true);
    expect(evaluateCondition(notInCond, { status: "archived" })).toBe(false);
    expect(evaluateCondition(notInCond, { status: "hidden" })).toBe(false);

    const inMixed: FieldCondition = { field: "tier", op: "in", values: [1, 2, true] };
    expect(evaluateCondition(inMixed, { tier: 2 })).toBe(true);
    expect(evaluateCondition(inMixed, { tier: true })).toBe(true);
    expect(evaluateCondition(inMixed, { tier: "2" })).toBe(false);
  });

  it("filled and blank: non-null, non-empty string, non-empty array; 0 and false are filled", () => {
    const filled: FieldCondition = { field: "note", op: "filled" };
    const blank: FieldCondition = { field: "note", op: "blank" };

    const filledValues: FieldValue[] = ["có chữ", 0, 42, false, true, ["a"]];
    for (const val of filledValues) {
      expect(evaluateCondition(filled, { note: val })).toBe(true);
      expect(evaluateCondition(blank, { note: val })).toBe(false);
    }

    const blankValues: FieldValue[] = [null, "", "   ", []];
    for (const val of blankValues) {
      expect(evaluateCondition(filled, { note: val })).toBe(false);
      expect(evaluateCondition(blank, { note: val })).toBe(true);
    }
    expect(evaluateCondition(filled, {})).toBe(false);
    expect(evaluateCondition(blank, {})).toBe(true);
  });
});

describe("isFieldDisabled, payloadOf, and checkField with disabled_when", () => {
  const fields: Field[] = [
    { type: "toggle", name: "on_sale", label: "Khuyến mãi", default: false },
    {
      type: "money",
      name: "sale_price",
      label: "Giá khuyến mãi",
      currency: "VND",
      required: true,
      disabled_when: { field: "on_sale", op: "eq", value: false },
    },
    { type: "text", name: "fixed", label: "Cố định", disabled: true },
  ];

  it("evaluates static disabled and conditional disabled_when together", () => {
    expect(isFieldDisabled(fields[1]!, { on_sale: false })).toBe(true);
    expect(isFieldDisabled(fields[1]!, { on_sale: true })).toBe(false);
    expect(isFieldDisabled(fields[2]!, { on_sale: true })).toBe(true);
  });

  it("omits conditionally disabled fields from create and edit payloads while values stay intact", () => {
    const values = { on_sale: false, sale_price: 250000, fixed: "x" };
    expect(payloadOf(fields, values)).toEqual({ on_sale: false });

    const loaded = { on_sale: true, sale_price: 300000, fixed: "x" };
    expect(payloadOf(fields, values, loaded)).toEqual({ on_sale: false });

    const unlocked = { on_sale: true, sale_price: 250000, fixed: "x" };
    expect(payloadOf(fields, unlocked, loaded)).toEqual({ sale_price: 250000 });
  });

  it("skips client validation rules when disabled dynamically", () => {
    expect(checkField(fields[1]!, null, text, "vi", true)).toBeUndefined();
    expect(checkField(fields[1]!, null, text, "vi", false)).toBe(text.ruleRequired);
  });
});
