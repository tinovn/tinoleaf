import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it } from "vitest";
import type { ToggleField as Node } from "../../schema";
import { renderField } from "./test-helpers";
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

it("sends a boolean when switched", async () => {
  const user = userEvent.setup();
  const { onChange } = renderField(ToggleField, { field, value: false });
  await user.click(control());
  expect(onChange).toHaveBeenLastCalledWith(true);
  expect(control().getAttribute("aria-checked")).toBe("true");
  await user.click(control());
  expect(onChange).toHaveBeenLastCalledWith(false);
});

it("shows the error text", () => {
  renderField(ToggleField, { field, error: "Không bật được" });
  expect(screen.getByText("Không bật được").id).toBe("e");
});

it("is disabled when the field is", async () => {
  const user = userEvent.setup();
  const { onChange } = renderField(ToggleField, { field: { ...field, disabled: true }, value: false });
  expect(control().disabled).toBe(true);
  await user.click(control());
  expect(onChange).not.toHaveBeenCalled();
});
