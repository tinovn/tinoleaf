import { fireEvent, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { en as enText } from "../../i18n/en";
import type { JsonField as JsonFieldNode } from "../../schema";
import { fixture, json, renderPanel, type Route } from "../../test-utils/render-panel";
import { JsonField } from "./json-field";
import { checkJsonText } from "./json-syntax";
import { describedBy, renderField } from "./test-helpers";

const field: JsonFieldNode = {
  type: "json",
  name: "specs",
  label: "Thuộc tính kỹ thuật",
  hint: "Chuỗi JSON hợp lệ, tối đa 64 KB.",
};

const control = () => screen.getByLabelText("Thuộc tính kỹ thuật") as HTMLTextAreaElement;

describe("checkJsonText", () => {
  it("reports empty, valid, and exact 1-based line/column positions for syntax errors", () => {
    expect(checkJsonText("")).toEqual({ kind: "empty" });
    expect(checkJsonText("   \n\t ")).toEqual({ kind: "empty" });
    expect(checkJsonText('{"a": 1, "b": [true, null]}')).toEqual({
      kind: "valid",
      value: { a: 1, b: [true, null] },
    });

    // Missing value on line 1 col 7
    expect(checkJsonText('{"a": }')).toEqual({ kind: "invalid", position: { line: 1, column: 7 } });
    // Trailing comma before closing brace on line 3 col 1
    expect(checkJsonText('{\n  "a": 1,\n}')).toEqual({ kind: "invalid", position: { line: 3, column: 1 } });
    // Missing colon on line 2 col 7 (CRLF)
    expect(checkJsonText('{\r\n  "a" 1\r\n}')).toEqual({ kind: "invalid", position: { line: 2, column: 7 } });
    // Trailing non-whitespace after valid JSON
    expect(checkJsonText('{"a": 1} extra')).toEqual({ kind: "invalid", position: { line: 1, column: 10 } });
    // Invalid escape sequence
    expect(checkJsonText('{"a": "\\x"}')).toEqual({ kind: "invalid", position: { line: 1, column: 9 } });
    // Unquoted key
    expect(checkJsonText("{a: 1}")).toEqual({ kind: "invalid", position: { line: 1, column: 2 } });
  });
});

describe("JsonField", () => {
  it("renders a monospace Textarea with 8 rows by default and custom rows/placeholder", () => {
    const { unmount } = renderField(JsonField, { field, value: null });
    expect(control().tagName).toBe("TEXTAREA");
    expect(control().rows).toBe(8);
    expect(control().className).toContain("font-mono");
    expect(control().value).toBe("");
    const formatBtn = screen.getByRole("button", { name: "Định dạng lại" }) as HTMLButtonElement;
    expect(formatBtn.disabled).toBe(true);
    unmount();

    renderField(JsonField, {
      field: { ...field, rows: 12, placeholder: '{"key": "value"}' },
      value: '{"a":1}',
    });
    expect(control().rows).toBe(12);
    expect(control().placeholder).toBe('{"key": "value"}');
  });

  it("validates syntax live in vi and en, links error via aria-describedby, and formats valid JSON with 2 spaces", async () => {
    const user = userEvent.setup();
    const { onChange, unmount } = renderField(JsonField, { field, value: null });

    const formatBtn = screen.getByRole("button", { name: "Định dạng lại" }) as HTMLButtonElement;

    // Invalid JSON shows live Vietnamese error with line & column and disables format button.
    fireEvent.change(control(), { target: { value: '{\n  "a": \n}' } });
    const err = screen.getByText("Nội dung JSON không hợp lệ ở dòng 3, cột 1.");
    expect(err.id).toBe("e");
    expect(control().getAttribute("aria-invalid")).toBe("true");
    expect(describedBy(control())).toEqual(["h", "e"]);
    expect(formatBtn.disabled).toBe(true);

    // Fix into compact valid JSON: error disappears and format button enables.
    fireEvent.change(control(), { target: { value: '{"trong_luong_g":650,"tags":["dâu","kem"]}' } });
    expect(screen.queryByText(/Nội dung JSON không hợp lệ/)).toBeNull();
    expect(control().getAttribute("aria-invalid")).toBeNull();
    expect(formatBtn.disabled).toBe(false);

    // Clicking "Định dạng lại" indents with 2 spaces.
    await user.click(formatBtn);
    const formatted = '{\n  "trong_luong_g": 650,\n  "tags": [\n    "dâu",\n    "kem"\n  ]\n}';
    expect(control().value).toBe(formatted);
    expect(onChange).toHaveBeenLastCalledWith(formatted);

    // Clearing emits null and disables format button.
    fireEvent.change(control(), { target: { value: "" } });
    expect(onChange).toHaveBeenLastCalledWith(null);
    expect(formatBtn.disabled).toBe(true);
    unmount();

    // English locale message and button label.
    renderField(JsonField, {
      field,
      value: '{"a": }',
      ctx: { locale: "en", text: enText },
    });
    expect(screen.getByText("Invalid JSON at line 1, column 7.")).toBeTruthy();
    expect((screen.getByRole("button", { name: "Format JSON" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("shows server 422 errors over live syntax errors and locks textarea + format button when disabled", () => {
    const { update } = renderField(JsonField, {
      field,
      value: "{bad",
      error: "Nội dung vượt quá 64 KB.",
    });
    expect(screen.getByText("Nội dung vượt quá 64 KB.")).toBeTruthy();
    expect(screen.queryByText(/Nội dung JSON không hợp lệ/)).toBeNull();

    update({ field: { ...field, disabled: true }, value: '{"a": 1}', error: undefined });
    expect(control().disabled).toBe(true);
    expect((screen.getByRole("button", { name: "Định dạng lại" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("allows submitting invalid JSON on FormPage so the server decides and returns 422", async () => {
    const user = userEvent.setup();
    const routes: Route[] = [
      (req) => {
        if (req.url.pathname === "/admin/_schema" && req.url.searchParams.get("page") === "products/1/edit") {
          return json(fixture("page.shop-products-edit-conditions"));
        }
        if (req.method === "GET" && req.url.pathname === "/admin/_records/products/1") {
          return json(fixture("record.shop-product-json"));
        }
        if (req.method === "PATCH" && req.url.pathname === "/admin/_records/products/1") {
          return json({ message: "Validation failed.", errors: { specs: ["JSON không hợp lệ từ máy chủ."] } }, 422);
        }
        return undefined;
      },
    ];

    const { sent } = renderPanel("/admin/products/1/edit", routes);
    const specs = (await screen.findByLabelText("Thuộc tính kỹ thuật")) as HTMLTextAreaElement;
    expect(specs.rows).toBe(10);

    fireEvent.change(specs, { target: { value: '{"broken": }' } });
    expect(screen.getByText("Nội dung JSON không hợp lệ ở dòng 1, cột 12.")).toBeTruthy();

    // Save button is NOT blocked by client JSON syntax error: the server receives the value and returns 422.
    await user.click(screen.getByRole("button", { name: "Lưu" }));
    expect(sent("PATCH", "_records/products/1")).toHaveLength(1);
    expect(sent("PATCH", "_records/products/1")[0]?.body).toEqual({ specs: '{"broken": }' });
    expect(await screen.findByText("JSON không hợp lệ từ máy chủ.")).toBeTruthy();
  });
});
