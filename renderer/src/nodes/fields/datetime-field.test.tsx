import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it } from "vitest";
import type { DatetimeField as Node } from "../../schema";
import { loadDateTimePanels } from "../../tino-ui/components/datetime-panels-loader";
import { DatetimeField } from "./datetime-field";
import { describedBy, renderField } from "./test-helpers";

await loadDateTimePanels();

const field: Node = { type: "datetime", name: "publish_at", label: "Đăng lúc" };
const control = () => screen.getByLabelText("Đăng lúc") as HTMLInputElement;

it("shows the instant as wall time in the panel time zone", () => {
  // tino-ui 2.16.0: DateTimeInput is a text box with its own calendar, dd/mm/yyyy HH:mm; values in and out stay ISO.
  const { update } = renderField(DatetimeField, { field, value: "2026-12-01T08:00:00+07:00" });
  expect(control().type).toBe("text");
  expect(control().value).toBe("01/12/2026 08:00");
  update({ value: "2026-12-01T01:00:00Z" });
  expect(control().value).toBe("01/12/2026 08:00");
  update({ value: null });
  expect(control().value).toBe("");
});

it("follows the panel time zone, not the computer's", () => {
  renderField(DatetimeField, { field, value: "2026-12-01T08:00:00+07:00", ctx: { timezone: "UTC" } });
  expect(control().value).toBe("01/12/2026 01:00");
});

it("sends the typed wall time as RFC 3339 with the panel offset", async () => {
  const user = userEvent.setup();
  const { onChange } = renderField(DatetimeField, { field, value: "2026-12-01T08:00:00+07:00" });
  await user.clear(control());
  await user.type(control(), "01/12/2026 09:30");
  await user.tab();
  expect(onChange).toHaveBeenLastCalledWith("2026-12-01T09:30:00+07:00");
  expect(control().value).toBe("01/12/2026 09:30");
});

it("sends null once emptied", async () => {
  const user = userEvent.setup();
  const { onChange } = renderField(DatetimeField, { field, value: "2026-12-01T08:00:00+07:00" });
  await user.clear(control());
  await user.tab();
  expect(onChange).toHaveBeenLastCalledWith(null);
});

it("shows the error and points the control at it and at the hint", () => {
  renderField(DatetimeField, { field: { ...field, hint: "Giờ của cửa hàng" }, error: "Chưa có giờ" });
  expect(screen.getByText("Chưa có giờ").id).toBe("e");
  expect(control().getAttribute("aria-invalid")).toBe("true");
  expect(describedBy(control())).toEqual(["h", "e"]);
});

it("is disabled when the field is, and reports leaving it", async () => {
  const user = userEvent.setup();
  const { onBlur, unmount } = renderField(DatetimeField, { field });
  await user.click(control());
  await user.tab();
  expect(onBlur).toHaveBeenCalledTimes(1);
  unmount();
  renderField(DatetimeField, { field: { ...field, disabled: true } });
  expect(control().disabled).toBe(true);
});
