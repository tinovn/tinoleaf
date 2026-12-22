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

it("counts Unicode code points against max_length, highlights over-limit text, and does not hard-truncate paste", () => {
  const { update } = renderField(TextareaField, {
    field: { ...field, max_length: 6 },
    value: "Bánh \u{1F382}",
  });
  // "Bánh " (5 code points) + 1 non-BMP code point = 6 code points (UTF-16 length would be 7).
  const counter = screen.getByText("6 / 6");
  expect(counter.getAttribute("aria-live")).toBe("polite");
  expect(counter.className).toContain("text-ink-3");
  expect(control().getAttribute("maxlength")).toBeNull();

  update({ value: "Bánh kem" });
  const over = screen.getByText("8 / 6");
  expect(over.className).toContain("text-bad");
  expect(over.className).toContain("font-medium");
  expect(control().getAttribute("aria-invalid")).toBe("true");
});

it("hides the counter when no_character_count is true or max_length is omitted", () => {
  const { unmount } = renderField(TextareaField, { field, value: "Bánh" });
  expect(screen.queryByText(/\/ /)).toBeNull();
  unmount();

  renderField(TextareaField, {
    field: { ...field, max_length: 100, no_character_count: true },
    value: "Bánh",
  });
  expect(screen.queryByText(/\/ 100/)).toBeNull();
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
