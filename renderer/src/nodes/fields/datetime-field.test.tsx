import { fireEvent, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it } from "vitest";
import type { DatetimeField as Node } from "../../schema";
import { DatetimeField } from "./datetime-field";
import { describedBy, renderField } from "./test-helpers";

const field: Node = { type: "datetime", name: "publish_at", label: "Đăng lúc" };
const control = () => screen.getByLabelText("Đăng lúc") as HTMLInputElement;

it("shows the instant as wall time in the panel time zone", () => {
  const { update } = renderField(DatetimeField, { field, value: "2026-12-01T08:00:00+07:00" });
  expect(control().type).toBe("datetime-local");
  expect(control().value).toBe("2026-12-01T08:00");
  update({ value: "2026-12-01T01:00:00Z" });
  expect(control().value).toBe("2026-12-01T08:00");
  update({ value: null });
  expect(control().value).toBe("");
});

it("follows the panel time zone, not the computer's", () => {
  renderField(DatetimeField, { field, value: "2026-12-01T08:00:00+07:00", ctx: { timezone: "UTC" } });
  expect(control().value).toBe("2026-12-01T01:00");
});

it("sends the typed wall time as RFC 3339 with the panel offset", () => {
  const { onChange } = renderField(DatetimeField, { field, value: "2026-12-01T08:00:00+07:00" });
  fireEvent.change(control(), { target: { value: "2026-12-01T09:30" } });
  expect(onChange).toHaveBeenLastCalledWith("2026-12-01T09:30:00+07:00");
  expect(control().value).toBe("2026-12-01T09:30");
});

it("sends null once emptied", () => {
  const { onChange } = renderField(DatetimeField, { field, value: "2026-12-01T08:00:00+07:00" });
  fireEvent.change(control(), { target: { value: "" } });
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
