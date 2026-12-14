import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it } from "vitest";
import type { NumberField as Node } from "../../schema";
import { NumberField } from "./number-field";
import { describedBy, renderField } from "./test-helpers";

const field: Node = { type: "number", name: "stock", label: "Tồn kho" };
const control = () => screen.getByLabelText("Tồn kho") as HTMLInputElement;

it("is a text input with the suffix as its unit", () => {
  renderField(NumberField, { field: { ...field, suffix: "cái" }, value: 1204 });
  expect(control().type).toBe("text");
  // Grouped as everywhere else in the panel (list cells show 1.204 too).
  expect(control().value).toBe("1.204");
  expect(screen.getByText("cái")).toBeTruthy();
});

it("shows decimals with a comma in Vietnamese and a point in English", () => {
  const { unmount } = renderField(NumberField, { field, value: 12.5 });
  expect(control().value).toBe("12,5");
  unmount();
  renderField(NumberField, { field, value: 12.5, ctx: { locale: "en" } });
  expect(control().value).toBe("12.5");
});

it("sends a number for typed digits", async () => {
  const user = userEvent.setup();
  const { onChange } = renderField(NumberField, { field });
  await user.type(control(), "1204");
  expect(onChange).toHaveBeenLastCalledWith(1204);
});

it("keeps a comma being typed and sends the decimal", async () => {
  const user = userEvent.setup();
  const { onChange } = renderField(NumberField, { field });
  await user.type(control(), "12,");
  expect(control().value).toBe("12,");
  await user.type(control(), "5");
  expect(onChange).toHaveBeenLastCalledWith(12.5);
  expect(control().value).toBe("12,5");
});

it("reads marks in the panel language: vi groups with a point and uses a comma for decimals", async () => {
  const user = userEvent.setup();
  const { onChange } = renderField(NumberField, { field });
  await user.type(control(), "1.500,5,");
  expect(control().value).toBe("1.500,5");
  expect(onChange).toHaveBeenLastCalledWith(1500.5);
});

it("reads marks in the panel language: en groups with a comma and uses a point for decimals", async () => {
  const user = userEvent.setup();
  const { onChange } = renderField(NumberField, { field, ctx: { locale: "en" } });
  await user.type(control(), "1,500.5.");
  expect(control().value).toBe("1,500.5");
  expect(onChange).toHaveBeenLastCalledWith(1500.5);
});

it("leaving the field shows the number it stands for, grouped", async () => {
  const user = userEvent.setup();
  const { onChange } = renderField(NumberField, { field });
  await user.type(control(), "1.5");
  expect(onChange).toHaveBeenLastCalledWith(15);
  await user.tab();
  expect(control().value).toBe("15");
  await user.clear(control());
  await user.type(control(), "1500");
  await user.tab();
  expect(control().value).toBe("1.500");
});

it("refuses a minus sign when min does not allow negatives", async () => {
  const user = userEvent.setup();
  renderField(NumberField, { field: { ...field, min: 0 } });
  await user.type(control(), "-5");
  expect(control().value).toBe("5");
});

it("sends null for text that is not a number yet, and once cleared", async () => {
  const user = userEvent.setup();
  const { onChange } = renderField(NumberField, { field });
  await user.type(control(), "-");
  expect(control().value).toBe("-");
  expect(onChange).toHaveBeenLastCalledWith(null);
  await user.type(control(), "3");
  expect(onChange).toHaveBeenLastCalledWith(-3);
  await user.clear(control());
  expect(onChange).toHaveBeenLastCalledWith(null);
});

it("refuses letters, and a minus when min is 0", async () => {
  const user = userEvent.setup();
  const { onChange } = renderField(NumberField, { field: { ...field, min: 0 } });
  await user.type(control(), "-a");
  expect(control().value).toBe("");
  expect(onChange).not.toHaveBeenCalled();
});

it("asks for a digit keyboard only for whole, non-negative numbers", () => {
  const { unmount } = renderField(NumberField, { field: { ...field, min: 0 } });
  expect(control().inputMode).toBe("numeric");
  unmount();
  const second = renderField(NumberField, { field: { ...field, min: 0, step: 0.5 } });
  expect(control().inputMode).toBe("decimal");
  second.unmount();
  renderField(NumberField, { field });
  expect(control().inputMode).toBe("decimal");
});

it("shows a new outer value, as after a form reset", async () => {
  const user = userEvent.setup();
  const { update } = renderField(NumberField, { field, value: 5 });
  await user.clear(control());
  await user.type(control(), "12");
  update({ value: 7.5 });
  expect(control().value).toBe("7,5");
  update({ value: null });
  expect(control().value).toBe("");
});

it("shows the error and points the control at it and at the hint", () => {
  renderField(NumberField, { field: { ...field, hint: "Số trong kho" }, error: "Phải từ 0" });
  expect(screen.getByText("Phải từ 0").id).toBe("e");
  expect(control().getAttribute("aria-invalid")).toBe("true");
  expect(describedBy(control())).toEqual(["h", "e"]);
});

it("is disabled when the field is, and reports leaving it", async () => {
  const user = userEvent.setup();
  const { onBlur, unmount } = renderField(NumberField, { field });
  await user.click(control());
  await user.tab();
  expect(onBlur).toHaveBeenCalledTimes(1);
  unmount();
  renderField(NumberField, { field: { ...field, disabled: true } });
  expect(control().disabled).toBe(true);
});
