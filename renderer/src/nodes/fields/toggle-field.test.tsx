import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it } from "vitest";
import type { ToggleField as Node } from "../../schema";
import { describedBy, renderField } from "./test-helpers";
import { ToggleField } from "./toggle-field";

const field: Node = { type: "toggle", name: "active", label: "Đang bán" };
const control = () => screen.getByRole("switch", { name: "Đang bán" }) as HTMLButtonElement;

it("is on only for true", () => {
  const { update } = renderField(ToggleField, { field, value: true });
  expect(control().getAttribute("aria-checked")).toBe("true");
  update({ value: false });
  expect(control().getAttribute("aria-checked")).toBe("false");
  update({ value: null });
  expect(control().getAttribute("aria-checked")).toBe("false");
});

it("sends a boolean when switched, including via its FieldRow label", async () => {
  const user = userEvent.setup();
  const { onChange } = renderField(ToggleField, { field, value: false });
  await user.click(control());
  expect(onChange).toHaveBeenLastCalledWith(true);
  expect(control().getAttribute("aria-checked")).toBe("true");
  await user.click(screen.getByText("Đang bán"));
  expect(onChange).toHaveBeenLastCalledWith(false);
});

it("wires id, aria-describedby, aria-invalid, focus, and blur on the switch", async () => {
  const user = userEvent.setup();
  const { onBlur } = renderField(ToggleField, {
    field: { ...field, hint: "Hiện trên cửa hàng" },
    error: "Không bật được",
  });
  const sw = control();
  expect(sw.id).toBe("c");
  expect(screen.getByText("Đang bán").tagName).toBe("LABEL");
  expect(screen.getByText("Đang bán").getAttribute("for")).toBe("c");
  expect(screen.getByText("Hiện trên cửa hàng").id).toBe("h");
  expect(screen.getByText("Không bật được").id).toBe("e");
  expect(sw.getAttribute("aria-invalid")).toBe("true");
  expect(describedBy(sw)).toEqual(["h", "e"]);

  document.getElementById("c")?.focus();
  expect(document.activeElement).toBe(sw);
  await user.tab();
  expect(onBlur).toHaveBeenCalledTimes(1);
});

it("is disabled when the field is", async () => {
  const user = userEvent.setup();
  const { onChange } = renderField(ToggleField, { field: { ...field, disabled: true }, value: false });
  expect(control().disabled).toBe(true);
  await user.click(control());
  expect(onChange).not.toHaveBeenCalled();
});
