import { fireEvent, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it } from "vitest";
import type { DateField as Node } from "../../schema";
import { DateField } from "./date-field";
import { describedBy, renderField } from "./test-helpers";

const field: Node = { type: "date", name: "released_on", label: "Ngày mở bán" };
const control = () => screen.getByLabelText("Ngày mở bán") as HTMLInputElement;

it("shows the date in a date input, and nothing for null", () => {
  const { update } = renderField(DateField, { field, value: "2026-12-14" });
  expect(control().type).toBe("date");
  expect(control().value).toBe("2026-12-14");
  update({ value: null });
  expect(control().value).toBe("");
});

it("sends the typed date as YYYY-MM-DD", async () => {
  const user = userEvent.setup();
  const { onChange } = renderField(DateField, { field });
  await user.type(control(), "2026-12-14");
  expect(onChange).toHaveBeenLastCalledWith("2026-12-14");
  expect(control().value).toBe("2026-12-14");
});

it("sends null once emptied", () => {
  const { onChange } = renderField(DateField, { field, value: "2026-12-14" });
  fireEvent.change(control(), { target: { value: "" } });
  expect(onChange).toHaveBeenLastCalledWith(null);
});

it("shows the error and points the control at it and at the hint", () => {
  renderField(DateField, { field: { ...field, hint: "Theo giờ cửa hàng" }, error: "Chưa có ngày" });
  expect(screen.getByText("Chưa có ngày").id).toBe("e");
  expect(control().getAttribute("aria-invalid")).toBe("true");
  expect(describedBy(control())).toEqual(["h", "e"]);
});

it("is disabled when the field is, and reports leaving it", async () => {
  const user = userEvent.setup();
  const { onBlur, unmount } = renderField(DateField, { field });
  await user.click(control());
  await user.tab();
  expect(onBlur).toHaveBeenCalledTimes(1);
  unmount();
  renderField(DateField, { field: { ...field, disabled: true } });
  expect(control().disabled).toBe(true);
});
