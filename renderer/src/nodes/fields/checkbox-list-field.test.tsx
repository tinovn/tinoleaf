import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it } from "vitest";
import type { CheckboxListField as Node } from "../../schema";
import { CheckboxListField } from "./checkbox-list-field";
import { describedBy, renderField } from "./test-helpers";

const baseField: Node = {
  type: "checkbox_list",
  name: "channels",
  label: "Kênh mở bán",
  options: [
    { value: "web", label: "Website cửa hàng", description: "Đặt giao tận nơi trong ngày" },
    { value: "pos", label: "Quầy tại tiệm", description: "Bán trực tiếp tại quầy" },
    { value: "delivery", label: "Ứng dụng giao hàng" },
  ],
  columns: 2,
  bulk_toggleable: true,
};

it("checks and unchecks options and shows descriptions", async () => {
  const user = userEvent.setup();
  const { onChange } = renderField(CheckboxListField, { field: baseField, value: ["web"] });
  expect(screen.getByText("Đặt giao tận nơi trong ngày")).toBeTruthy();

  const web = screen.getByRole("checkbox", { name: /Website cửa hàng/ }) as HTMLInputElement;
  const pos = screen.getByRole("checkbox", { name: /Quầy tại tiệm/ }) as HTMLInputElement;
  expect(web.checked).toBe(true);
  expect(pos.checked).toBe(false);

  await user.click(pos);
  expect(onChange).toHaveBeenLastCalledWith(["web", "pos"]);
  expect(pos.checked).toBe(true);

  await user.click(web);
  expect(onChange).toHaveBeenLastCalledWith(["pos"]);
  expect(web.checked).toBe(false);
});

it("toggles all options when bulk_toggleable is enabled", async () => {
  const user = userEvent.setup();
  const { onChange } = renderField(CheckboxListField, { field: baseField, value: ["web"] });

  const selectAll = screen.getByRole("button", { name: "Chọn tất cả" });
  await user.click(selectAll);
  expect(onChange).toHaveBeenLastCalledWith(["web", "pos", "delivery"]);

  const deselectAll = screen.getByRole("button", { name: "Bỏ chọn tất cả" });
  await user.click(deselectAll);
  expect(onChange).toHaveBeenLastCalledWith([]);
});

it("moves focus with Arrow/Home/End and toggles with Space", async () => {
  const user = userEvent.setup();
  const { onChange } = renderField(CheckboxListField, { field: baseField, value: [] });
  const boxes = screen.getAllByRole("checkbox") as HTMLInputElement[];

  boxes[0]!.focus();
  await user.keyboard(" ");
  expect(onChange).toHaveBeenLastCalledWith(["web"]);

  await user.keyboard("{ArrowDown}");
  expect(document.activeElement).toBe(boxes[1]);
  await user.keyboard(" ");
  expect(onChange).toHaveBeenLastCalledWith(["web", "pos"]);

  await user.keyboard("{End}");
  expect(document.activeElement).toBe(boxes[2]);

  await user.keyboard("{Home}");
  expect(document.activeElement).toBe(boxes[0]);
});

it("links hint and error via aria-describedby and reports blur once focus leaves the group", async () => {
  const user = userEvent.setup();
  const { onBlur } = renderField(CheckboxListField, {
    field: { ...baseField, hint: "Chọn tối thiểu 1 kênh" },
    error: "Chọn ít nhất 1 mục.",
  });
  const group = screen.getByRole("group", { name: "Kênh mở bán" });
  expect(describedBy(group)).toEqual(["h", "e"]);
  const boxes = screen.getAllByRole("checkbox");
  expect(boxes[0]!.getAttribute("aria-invalid")).toBe("true");
  expect(describedBy(boxes[0]!)).toEqual(["h", "e"]);

  await user.click(boxes[0]!);
  await user.click(boxes[1]!);
  expect(onBlur).not.toHaveBeenCalled();

  // Move focus outside the fieldset
  boxes[1]!.blur();
  expect(onBlur).toHaveBeenCalledTimes(1);
});

it("disables all checkboxes and the bulk toggle when disabled", async () => {
  const user = userEvent.setup();
  const { onChange } = renderField(CheckboxListField, {
    field: { ...baseField, disabled: true },
    value: ["web"],
  });
  const boxes = screen.getAllByRole("checkbox") as HTMLInputElement[];
  expect(boxes.every((b) => b.disabled)).toBe(true);
  const bulk = screen.getByRole("button", { name: "Chọn tất cả" }) as HTMLButtonElement;
  expect(bulk.disabled).toBe(true);

  await user.click(boxes[1]!);
  await user.click(bulk);
  expect(onChange).not.toHaveBeenCalled();
});
