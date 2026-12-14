import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it } from "vitest";
import type { TextareaField as Node } from "../../schema";
import { describedBy, renderField } from "./test-helpers";
import { TextareaField } from "./textarea-field";

const field: Node = { type: "textarea", name: "description", label: "Mô tả" };
const control = () => screen.getByLabelText("Mô tả") as HTMLTextAreaElement;

it("shows the value, 4 rows by default, and an empty text for null", () => {
  const { update } = renderField(TextareaField, { field, value: "Bánh mềm" });
  expect(control().tagName).toBe("TEXTAREA");
  expect(control().value).toBe("Bánh mềm");
  expect(control().rows).toBe(4);
  update({ value: null });
  expect(control().value).toBe("");
});

it("sends the typed text, and null once it is cleared", async () => {
  const user = userEvent.setup();
  const { onChange } = renderField(TextareaField, { field: { ...field, rows: 6, placeholder: "Vài dòng" } });
  expect(control().rows).toBe(6);
  expect(control().placeholder).toBe("Vài dòng");
  await user.type(control(), "Ngon");
  expect(onChange).toHaveBeenLastCalledWith("Ngon");
  await user.clear(control());
  expect(onChange).toHaveBeenLastCalledWith(null);
});

it("counts characters against max_length, which is also the browser limit", () => {
  renderField(TextareaField, { field: { ...field, max_length: 100 }, value: "Bánh" });
  expect(screen.getByText("4 / 100")).toBeTruthy();
  expect(control().maxLength).toBe(100);
});

it("has no counter without max_length", () => {
  renderField(TextareaField, { field, value: "Bánh" });
  expect(screen.queryByText(/\/ /)).toBeNull();
});

it("shows the error and points the control at it and at the hint", () => {
  renderField(TextareaField, { field: { ...field, hint: "Hiện ở trang sản phẩm" }, error: "Quá dài" });
  expect(screen.getByText("Quá dài").id).toBe("e");
  expect(control().getAttribute("aria-invalid")).toBe("true");
  expect(describedBy(control())).toEqual(["h", "e"]);
});

it("is disabled when the field is, and reports leaving it", async () => {
  const user = userEvent.setup();
  const { onBlur, unmount } = renderField(TextareaField, { field });
  await user.click(control());
  await user.tab();
  expect(onBlur).toHaveBeenCalledTimes(1);
  unmount();
  renderField(TextareaField, { field: { ...field, disabled: true } });
  expect(control().disabled).toBe(true);
});
