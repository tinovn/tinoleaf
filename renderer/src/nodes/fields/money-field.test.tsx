import { fireEvent, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it } from "vitest";
import type { MoneyField as Node } from "../../schema";
import { MoneyField } from "./money-field";
import { renderField } from "./test-helpers";

const field: Node = { type: "money", name: "price", label: "Giá bán", currency: "VND", min: 0 };
const control = () => screen.getByLabelText("Giá bán, đơn vị đồng") as HTMLInputElement;

it("shows the saved amount grouped, with đ as its unit and a full name for screen readers", () => {
  renderField(MoneyField, { field, value: 390000 });
  expect(control().value).toBe("390.000");
  expect(control().type).toBe("text");
  expect(screen.getByText("đ")).toBeTruthy();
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

it("keeps the caret after the digit typed in the middle", async () => {
  const user = userEvent.setup();
  renderField(MoneyField, { field, value: 39000 });
  const input = control();
  await user.click(input);
  input.setSelectionRange(2, 2); // "39|.000"
  await user.keyboard("0");
  expect(input.value).toBe("390.000");
  expect(input.selectionStart).toBe(3); // "390|.000"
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

it("refuses an amount past Number.MAX_SAFE_INTEGER and keeps the last one", () => {
  const { onChange } = renderField(MoneyField, { field, value: 1 });
  fireEvent.change(control(), { target: { value: "9007199254740993" } });
  expect(control().value).toBe("1");
  expect(onChange).not.toHaveBeenCalled();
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
