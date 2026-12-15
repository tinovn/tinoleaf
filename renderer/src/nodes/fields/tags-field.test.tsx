import { fireEvent, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it } from "vitest";
import type { TagsField as Node } from "../../schema";
import { TagsField } from "./tags-field";
import { describedBy, renderField } from "./test-helpers";

const baseField: Node = {
  type: "tags",
  name: "options",
  label: "Tuỳ chọn kèm theo",
  suggestions: ["Ghi chữ", "Nến", "Hộp quà", "Giao nhanh"],
  max_items: 6,
  max_tag_length: 32,
};

const input = () => screen.getByRole("textbox", { name: "Tuỳ chọn kèm theo" }) as HTMLInputElement;

it("adds tags on Enter and comma, trims whitespace, and ignores duplicates", async () => {
  const user = userEvent.setup();
  const { onChange } = renderField(TagsField, { field: baseField, value: ["Ghi chữ"] });

  await user.type(input(), "  Đá khô  {Enter}");
  expect(onChange).toHaveBeenLastCalledWith(["Ghi chữ", "Đá khô"]);
  expect(input().value).toBe("");

  await user.type(input(), "Túi giữ lạnh,");
  expect(onChange).toHaveBeenLastCalledWith(["Ghi chữ", "Đá khô", "Túi giữ lạnh"]);
  expect(input().value).toBe("");

  // Duplicate tag is ignored
  await user.type(input(), "Đá khô{Enter}");
  expect(onChange).toHaveBeenLastCalledWith(["Ghi chữ", "Đá khô", "Túi giữ lạnh"]);
});

it("does not commit early while Vietnamese IME is composing", () => {
  const { onChange } = renderField(TagsField, { field: baseField, value: [] });
  const el = input();

  fireEvent.compositionStart(el);
  fireEvent.change(el, { target: { value: "Bánh nươ" } });
  fireEvent.keyDown(el, { key: "Enter", isComposing: true });
  fireEvent.keyDown(el, { key: ",", isComposing: true });
  expect(onChange).not.toHaveBeenCalled();

  // Also test native keyCode 229 fallback without compositionStart
  fireEvent.compositionEnd(el);
  fireEvent.keyDown(el, { key: "Enter", keyCode: 229 });
  expect(onChange).not.toHaveBeenCalled();

  // Once composition finishes, Enter commits the full Vietnamese tag
  fireEvent.change(el, { target: { value: "Bánh nướng" } });
  fireEvent.keyDown(el, { key: "Enter" });
  expect(onChange).toHaveBeenLastCalledWith(["Bánh nướng"]);
});

it("removes tags with Backspace on empty input and via the remove button", async () => {
  const user = userEvent.setup();
  const { onChange } = renderField(TagsField, { field: baseField, value: ["Ghi chữ", "Nến", "Đá khô"] });

  await user.click(input());
  await user.keyboard("{Backspace}");
  expect(onChange).toHaveBeenLastCalledWith(["Ghi chữ", "Nến"]);

  await user.click(screen.getByRole("button", { name: "Gỡ Ghi chữ" }));
  expect(onChange).toHaveBeenLastCalledWith(["Nến"]);
});

it("toggles suggestion chips with ChipSelect while keeping custom tags", async () => {
  const user = userEvent.setup();
  const { onChange } = renderField(TagsField, { field: baseField, value: ["Đá khô"] });

  const gift = screen.getByRole("button", { name: "Hộp quà" });
  expect(gift.getAttribute("aria-pressed")).toBe("false");
  await user.click(gift);
  expect(onChange).toHaveBeenLastCalledWith(["Đá khô", "Hộp quà"]);
  expect(gift.getAttribute("aria-pressed")).toBe("true");

  await user.click(gift);
  expect(onChange).toHaveBeenLastCalledWith(["Đá khô"]);
});

it("commits pending text on blur and reports onBlur", async () => {
  const user = userEvent.setup();
  const { onChange, onBlur } = renderField(TagsField, { field: baseField, value: [] });

  await user.type(input(), "Thiệp chúc mừng");
  fireEvent.blur(input());
  expect(onChange).toHaveBeenLastCalledWith(["Thiệp chúc mừng"]);
  expect(onBlur).toHaveBeenCalledTimes(1);
});

it("links hint and error via aria-describedby and supports disabled state", () => {
  const { unmount } = renderField(TagsField, {
    field: { ...baseField, hint: "Tối đa 6 thẻ" },
    error: "Chọn tối đa 6 mục.",
  });
  expect(input().getAttribute("aria-invalid")).toBe("true");
  expect(describedBy(input())).toEqual(["h", "e"]);
  unmount();

  renderField(TagsField, {
    field: { ...baseField, disabled: true },
    value: ["Ghi chữ"],
  });
  expect(input().disabled).toBe(true);
  expect(screen.queryByRole("button", { name: "Gỡ Ghi chữ" })).toBeNull();
  const suggestion = screen.getByRole("button", { name: "Nến" }) as HTMLButtonElement;
  expect(suggestion.disabled).toBe(true);
});
