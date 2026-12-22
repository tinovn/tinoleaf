import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import type { RadioField as Node } from "../../schema";
import { RadioField } from "./radio-field";
import { describedBy, renderField } from "./test-helpers";

const baseField: Node = {
  type: "radio",
  name: "tier",
  label: "Hạng khách hàng",
  options: [
    { value: "regular", label: "Thường", description: "Tích điểm cơ bản 1%" },
    { value: "vip", label: "Thân thiết", description: "Ưu đãi sinh nhật" },
    { value: "new", label: "Mới", description: "Khách vừa đăng ký" },
  ],
};

describe("RadioField (list mode)", () => {
  it("renders a radiogroup with descriptions and selects by click", async () => {
    const user = userEvent.setup();
    const { onChange } = renderField(RadioField, { field: baseField, value: "regular" });
    const group = screen.getByRole("radiogroup", { name: "Hạng khách hàng" });
    expect(group).toBeTruthy();
    expect(screen.getByText("Tích điểm cơ bản 1%")).toBeTruthy();

    const regular = screen.getByRole("radio", { name: /Thường/ });
    const vip = screen.getByRole("radio", { name: /Thân thiết/ });
    expect(regular.getAttribute("aria-checked")).toBe("true");
    expect(vip.getAttribute("aria-checked")).toBe("false");

    await user.click(vip);
    expect(onChange).toHaveBeenLastCalledWith("vip");
    expect(vip.getAttribute("aria-checked")).toBe("true");
  });

  it("supports Arrow, Home, End and Space keyboard navigation", async () => {
    const user = userEvent.setup();
    const { onChange } = renderField(RadioField, { field: baseField, value: null });
    const radios = screen.getAllByRole("radio");
    radios[0]!.focus();

    await user.keyboard(" ");
    expect(onChange).toHaveBeenLastCalledWith("regular");

    await user.keyboard("{ArrowDown}");
    expect(onChange).toHaveBeenLastCalledWith("vip");
    expect(document.activeElement).toBe(radios[1]);

    await user.keyboard("{End}");
    expect(onChange).toHaveBeenLastCalledWith("new");
    expect(document.activeElement).toBe(radios[2]);

    await user.keyboard("{ArrowDown}");
    expect(onChange).toHaveBeenLastCalledWith("regular");
    expect(document.activeElement).toBe(radios[0]);

    await user.keyboard("{ArrowUp}");
    expect(onChange).toHaveBeenLastCalledWith("new");
    expect(document.activeElement).toBe(radios[2]);

    await user.keyboard("{Home}");
    expect(onChange).toHaveBeenLastCalledWith("regular");
    expect(document.activeElement).toBe(radios[0]);
  });

  it("wires hint, error, aria-invalid and reports blur when leaving the group", async () => {
    const user = userEvent.setup();
    const { onBlur } = renderField(RadioField, {
      field: { ...baseField, hint: "Chọn hạng áp dụng" },
      error: "Ô này không được để trống.",
    });
    const group = screen.getByRole("radiogroup", { name: "Hạng khách hàng" });
    expect(group.getAttribute("aria-invalid")).toBe("true");
    expect(describedBy(group)).toEqual(["h", "e"]);

    const radios = screen.getAllByRole("radio");
    await user.click(radios[0]!);
    expect(onBlur).not.toHaveBeenCalled();
    await user.tab();
    expect(onBlur).toHaveBeenCalledTimes(1);
  });

  it("disables all options when field.disabled is true", async () => {
    const user = userEvent.setup();
    const { onChange } = renderField(RadioField, {
      field: { ...baseField, disabled: true },
      value: "regular",
    });
    const vip = screen.getByRole("radio", { name: /Thân thiết/ }) as HTMLButtonElement;
    expect(vip.disabled).toBe(true);
    await user.click(vip);
    expect(onChange).not.toHaveBeenCalled();
  });
});

describe("RadioField (cards mode)", () => {
  const cardsField: Node = { ...baseField, cards: true };

  it("renders RadioCards and selects by click and arrow keys", async () => {
    const user = userEvent.setup();
    const { onChange } = renderField(RadioField, { field: cardsField, value: "regular" });
    const radios = screen.getAllByRole("radio");
    expect(radios).toHaveLength(3);
    expect(radios[0]!.getAttribute("aria-checked")).toBe("true");

    await user.click(radios[1]!);
    expect(onChange).toHaveBeenLastCalledWith("vip");
    expect(radios[1]!.getAttribute("aria-checked")).toBe("true");

    await user.keyboard("{ArrowRight}");
    expect(onChange).toHaveBeenLastCalledWith("new");
    expect(document.activeElement).toBe(radios[2]);
  });

  it("disables cards when field.disabled is true", async () => {
    const user = userEvent.setup();
    const { onChange } = renderField(RadioField, {
      field: { ...cardsField, disabled: true },
      value: "vip",
    });
    const radios = screen.getAllByRole("radio") as HTMLButtonElement[];
    expect(radios.every((r) => r.disabled)).toBe(true);
    expect(radios[1]!.getAttribute("aria-checked")).toBe("true");
    await user.click(radios[0]!);
    expect(onChange).not.toHaveBeenCalled();
  });
});

describe("RadioField (buttons mode - ChoiceButtons v1.20)", () => {
  const buttonsField: Node = {
    type: "radio",
    name: "display",
    label: "Kiểu hiển thị",
    buttons: true,
    options: [
      { value: "buttons", label: "Nút chọn", icon: "blocks", color: "info", description: "Một chạm" },
      { value: "dropdown", label: "Danh sách thả", icon: "list", color: "neutral" },
      { value: "swatch", label: "Ô màu", icon: "tag", color: "warning" },
    ],
  };

  it("renders ChoiceButtons with icons, semantic tones, hints, click selection, and Arrow/Home/End keys", async () => {
    const user = userEvent.setup();
    const { onChange, onBlur } = renderField(RadioField, {
      field: { ...buttonsField, hint: "Chọn cách vẽ cho khách" },
      value: "buttons",
      error: "Không hợp lệ",
    });

    const group = screen.getByRole("radiogroup", { name: "Kiểu hiển thị" });
    expect(group.getAttribute("aria-invalid")).toBe("true");
    expect(describedBy(group)).toEqual(["h", "e"]);
    expect(screen.getByText("Một chạm")).toBeTruthy();

    const radios = screen.getAllByRole("radio");
    expect(radios).toHaveLength(3);
    expect(radios[0]!.getAttribute("aria-checked")).toBe("true");
    expect(radios[0]!.className).toContain("bg-info-bg");

    await user.click(radios[2]!);
    expect(onChange).toHaveBeenLastCalledWith("swatch");
    expect(radios[2]!.getAttribute("aria-checked")).toBe("true");
    expect(radios[2]!.className).toContain("bg-warn-bg");

    await user.keyboard("{ArrowRight}");
    expect(onChange).toHaveBeenLastCalledWith("buttons");
    expect(document.activeElement).toBe(radios[0]);

    await user.keyboard("{End}");
    expect(onChange).toHaveBeenLastCalledWith("swatch");
    expect(document.activeElement).toBe(radios[2]);

    await user.keyboard("{Home}");
    expect(onChange).toHaveBeenLastCalledWith("buttons");
    expect(document.activeElement).toBe(radios[0]);

    await user.tab();
    expect(onBlur).toHaveBeenCalledTimes(1);
  });

  it("disables ChoiceButtons when field.disabled is true", async () => {
    const user = userEvent.setup();
    const { onChange } = renderField(RadioField, {
      field: { ...buttonsField, disabled: true },
      value: "dropdown",
    });
    const radios = screen.getAllByRole("radio") as HTMLButtonElement[];
    expect(radios.every((r) => r.disabled)).toBe(true);
    await user.click(radios[0]!);
    expect(onChange).not.toHaveBeenCalled();
  });
});
