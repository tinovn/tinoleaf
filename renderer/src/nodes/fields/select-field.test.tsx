import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it } from "vitest";
import { vi as viText } from "../../i18n/vi";
import type { SelectField as Node } from "../../schema";
import { SelectField } from "./select-field";
import { describedBy, renderField } from "./test-helpers";

const field: Node = {
  type: "select",
  name: "status",
  label: "Trạng thái",
  options: [
    { value: "draft", label: "Nháp" },
    { value: "published", label: "Đang bán" },
  ],
};
const control = () => screen.getByLabelText("Trạng thái") as HTMLSelectElement;
const optionTexts = () => within(control()).getAllByRole("option").map((o) => o.textContent);

it("shows the choices after a placeholder, and the current value", () => {
  renderField(SelectField, { field, value: "published" });
  expect(optionTexts()).toEqual([viText.selectPlaceholder, "Nháp", "Đang bán"]);
  expect(control().value).toBe("published");
});

it("uses the field's own placeholder and shows it for null", () => {
  renderField(SelectField, { field: { ...field, placeholder: "Chọn trạng thái" }, value: null });
  expect(optionTexts()[0]).toBe("Chọn trạng thái");
  expect(control().value).toBe("");
});

it("sends the picked value, and null for the placeholder", async () => {
  const user = userEvent.setup();
  const { onChange } = renderField(SelectField, { field, value: "draft" });
  await user.selectOptions(control(), "published");
  expect(onChange).toHaveBeenLastCalledWith("published");
  await user.selectOptions(control(), "");
  expect(onChange).toHaveBeenLastCalledWith(null);
});

it("shows the error and points the control at it and at the hint", () => {
  renderField(SelectField, { field: { ...field, hint: "Khách chỉ thấy sản phẩm đang bán" }, error: "Bắt buộc" });
  expect(screen.getByText("Bắt buộc").id).toBe("e");
  expect(control().getAttribute("aria-invalid")).toBe("true");
  expect(describedBy(control())).toEqual(["h", "e"]);
});

it("is disabled when the field is, and reports leaving it", async () => {
  const user = userEvent.setup();
  const { onBlur, unmount } = renderField(SelectField, { field });
  await user.click(control());
  await user.tab();
  expect(onBlur).toHaveBeenCalled();
  unmount();
  renderField(SelectField, { field: { ...field, disabled: true } });
  expect(control().disabled).toBe(true);
});
