import { screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { TextField as Node } from "../../schema";
import { renderField } from "./test-helpers";
import { TextField } from "./text-field";

const baseField: Node = { type: "text", name: "name", label: "Tên sản phẩm" };
const control = () => screen.getByLabelText("Tên sản phẩm") as HTMLInputElement;

describe("TextField character counter (v1.20)", () => {
  it("shows live Unicode code-point counter by default when max_length is set and highlights over-limit", () => {
    const { update } = renderField(TextField, {
      field: { ...baseField, max_length: 10 },
      value: "Phở bò \u{1F35C}",
    });
    // "Phở bò " (7) + 1 astral code point = 8 Unicode code points.
    const counter = screen.getByText("8 / 10");
    expect(counter.getAttribute("aria-live")).toBe("polite");
    expect(counter.className).toContain("tabular-nums");
    expect(counter.className).toContain("text-ink-3");
    expect(control().getAttribute("maxlength")).toBeNull();

    update({ value: "Bánh kem dâu tươi" });
    const over = screen.getByText("17 / 10");
    expect(over.className).toContain("text-bad");
    expect(over.className).toContain("font-medium");
    expect(control().getAttribute("aria-invalid")).toBe("true");
  });

  it("omits counter when max_length is absent or no_character_count is true", () => {
    const { unmount } = renderField(TextField, { field: baseField, value: "Bánh mì" });
    expect(screen.queryByText(/\/ /)).toBeNull();
    unmount();

    renderField(TextField, {
      field: { ...baseField, max_length: 120, no_character_count: true },
      value: "Bánh mì",
    });
    expect(screen.queryByText(/\/ 120/)).toBeNull();
  });
});
