import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it } from "vitest";
import type { DateField as Node } from "../../schema";
import { loadDateTimePanels } from "../../tino-ui/components/datetime-panels-loader";
import { DateField } from "./date-field";
import { describedBy, renderField } from "./test-helpers";

await loadDateTimePanels();

const field: Node = { type: "date", name: "released_on", label: "Ngày mở bán" };
const control = () => screen.getByLabelText("Ngày mở bán") as HTMLInputElement;

it("shows the date as dd/mm/yyyy in the date picker input, and nothing for null", () => {
  // tino-ui 2.16.0: DateTimeInput is a text box with its own calendar; values in and out stay ISO.
  const { update } = renderField(DateField, { field, value: "2026-12-14" });
  expect(control().type).toBe("text");
  expect(control().value).toBe("14/12/2026");
  update({ value: null });
  expect(control().value).toBe("");
});

it("sends the typed date as YYYY-MM-DD once the box is left", async () => {
  const user = userEvent.setup();
  const { onChange } = renderField(DateField, { field });
  await user.type(control(), "14/12/2026");
  await user.tab();
  expect(onChange).toHaveBeenLastCalledWith("2026-12-14");
  expect(control().value).toBe("14/12/2026");
});

it("sends null once emptied", async () => {
  const user = userEvent.setup();
  const { onChange } = renderField(DateField, { field, value: "2026-12-14" });
  await user.clear(control());
  await user.tab();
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
