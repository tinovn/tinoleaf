import { fireEvent, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it } from "vitest";
import type { MoneyField as Node } from "../../schema";
import { MoneyField } from "./money-field";
import { describedBy, renderField } from "./test-helpers";

const field: Node = { type: "money", name: "price", label: "Giá bán", currency: "VND", min: 0 };
const control = () => screen.getByLabelText("Giá bán, đơn vị đồng") as HTMLInputElement;

it("shows the saved amount grouped, with ₫ from MoneyInput and a full name for screen readers", () => {
  renderField(MoneyField, { field: { ...field, hint: "Tính theo đồng" }, value: 390000, error: "Phải từ 0" });
  expect(control().value).toBe("390.000");
  expect(control().type).toBe("text");
  expect(screen.getByText("₫")).toBeTruthy();
  expect(screen.getByText("Giá bán").tagName).toBe("LABEL");
  expect(screen.getByText("Giá bán").getAttribute("for")).toBe("c");
  expect(describedBy(control())).toEqual(["h", "e"]);
});

it("groups digits while typing and sends an integer", async () => {
  const user = userEvent.setup();
  const { onChange } = renderField(MoneyField, { field });
  await user.type(control(), "390000");
  expect(control().value).toBe("390.000");
  expect(onChange).toHaveBeenLastCalledWith(390000);
});

it("understands a pasted amount with unit and marks", async () => {
  const user = userEvent.setup();
  const { onChange } = renderField(MoneyField, { field });
  await user.click(control());
  await user.paste("1.250.000 đ");
  expect(control().value).toBe("1.250.000");
  expect(onChange).toHaveBeenLastCalledWith(1250000);
});

it("keeps the caret before the remaining digits when typing in the middle", async () => {
  const user = userEvent.setup();
  const { onChange } = renderField(MoneyField, { field, value: 39000 });
  const input = control();
  await user.click(input);
  input.setSelectionRange(2, 2); // "39|.000"
  await user.keyboard("0");
  expect(input.value).toBe("390.000");
  // MoneyInput keeps the three trailing digits "000" after the caret ("390.|000").
  expect(input.selectionStart).toBe(4);
  await user.keyboard("5");
  expect(input.value).toBe("3.905.000");
  expect(onChange).toHaveBeenLastCalledWith(3905000);
});

it("empty sends null; letters alone change nothing; minus is refused when min is 0", async () => {
  const user = userEvent.setup();
  const { onChange } = renderField(MoneyField, { field, value: 5000 });
  await user.clear(control());
  expect(onChange).toHaveBeenLastCalledWith(null);
  await user.type(control(), "-");
  expect(control().value).toBe("");
  await user.type(control(), "abc");
  expect(control().value).toBe("");
});

it("caps VND amounts within safe integers and refuses past Number.MAX_SAFE_INTEGER on custom currencies", () => {
  const { onChange, unmount } = renderField(MoneyField, { field, value: 1 });
  fireEvent.change(control(), { target: { value: "9007199254740993" } });
  const emitted = onChange.mock.calls.at(-1)?.[0];
  expect(typeof emitted).toBe("number");
  expect(Number.isSafeInteger(emitted)).toBe(true);
  expect(emitted).toBe(900719925474099);
  expect(control().value).toBe("900.719.925.474.099");
  unmount();

  const signedVnd: Node = { type: "money", name: "delta", label: "Chênh lệch", currency: "VND" };
  const signed = renderField(MoneyField, { field: signedVnd, value: 1 });
  const signedControl = screen.getByLabelText("Chênh lệch, đơn vị đồng") as HTMLInputElement;
  fireEvent.change(signedControl, { target: { value: "9007199254740993" } });
  expect(signedControl.value).toBe("1");
  expect(signed.onChange).not.toHaveBeenCalled();
});

it("waits for Vietnamese IME composition to finish before committing VND", () => {
  const { onChange } = renderField(MoneyField, { field, value: 390000 });
  const input = control();
  fireEvent.compositionStart(input);
  fireEvent.change(input, { target: { value: "390.000á5" } });
  expect(input.value).toBe("390.000á5");
  expect(onChange).not.toHaveBeenCalled();
  fireEvent.compositionEnd(input, { currentTarget: { value: "390.000á5" }, target: { value: "390.000á5" } });
  expect(onChange).toHaveBeenLastCalledWith(3900005);
  expect(input.value).toBe("3.900.005");
});

it("writes the amount in the new language when the panel language changes", async () => {
  const user = userEvent.setup();
  const usd: Node = { ...field, currency: "USD", decimals: 2 };
  const usdControl = () => screen.getByLabelText("Giá bán, đơn vị USD") as HTMLInputElement;
  const { update, onChange } = renderField(MoneyField, { field: usd, value: 1999 });
  expect(usdControl().value).toBe("19,99");
  // Only the marks follow ctx.locale here (the harness keeps the Vietnamese texts).
  update({ ctx: { locale: "en" } });
  expect(usdControl().value).toBe("19.99");
  await user.type(usdControl(), "{Backspace}");
  expect(onChange).toHaveBeenLastCalledWith(1990);
});

it("shows a new outer amount (form reset) and English marks", () => {
  const { update, unmount } = renderField(MoneyField, { field, value: 1000 });
  update({ value: 2500000 });
  expect(control().value).toBe("2.500.000");
  unmount();
  renderField(MoneyField, { field, value: 2500000, ctx: { locale: "en" } });
  expect(control().value).toBe("2,500,000");
  expect(screen.getByText("₫")).toBeTruthy();
});
