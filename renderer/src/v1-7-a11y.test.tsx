// Accessibility (axe-core WCAG 2.2 AA) checks for v1.7 UI additions:
// - JsonField (valid, invalid live error, disabled)
// - Truncated TextCell with tino-ui Tooltip (closed, focused/open portal, copyable)
// - Conditionally locked fields via `disabled_when` (locked, unlocked, 422 error)
// - JsonEntry with bare CodeBlock
import { createRequire } from "node:module";
import { resolve } from "node:path";
import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { vi as viText } from "./i18n/vi";
import { toTableColumn } from "./nodes/columns";
import { TextCell } from "./nodes/columns/text-cell";
import { JsonEntryView } from "./nodes/entries/json-entry";
import { JsonField } from "./nodes/fields/json-field";
import { defaultCtx, renderField } from "./nodes/fields/test-helpers";
import type { JsonEntry, JsonField as JsonFieldNode, Row, TextColumn } from "./schema";
import { fixture, json, renderPanel, type Route } from "./test-utils/render-panel";
import { DataTable, TinoUIProvider } from "./tino-ui";

interface AxeViolation {
  id: string;
  impact?: string | null;
  help: string;
  nodes: Array<{ target: string[] }>;
}

interface AxeRunner {
  run(
    context: Document | Element,
    options?: { runOnly?: { type: "tag"; values: string[] }; rules?: Record<string, { enabled: boolean }> },
  ): Promise<{ violations: AxeViolation[] }>;
}

const req = createRequire(resolve(process.cwd(), "package.json"));
const axe = createRequire(req.resolve("@axe-core/playwright"))("axe-core") as AxeRunner;

const WCAG_TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];

async function expectNoAxeViolations(root: Element, name: string) {
  const results = await axe.run(root, {
    runOnly: { type: "tag", values: WCAG_TAGS },
    // jsdom has no layout/canvas pixel rendering for computed color contrast; visual contrast uses tino-ui tokens.
    rules: { "color-contrast": { enabled: false } },
  });
  const summary = results.violations.map(
    (v) => `${v.id} (${v.impact ?? "unknown"}): ${v.help} [${v.nodes.map((n) => n.target.join(" ")).join(" | ")}]`,
  );
  expect(summary, `${name}:\n${summary.join("\n")}`).toEqual([]);
}

describe("v1.7 axe accessibility", () => {
  it("JsonField passes axe in valid, invalid syntax, and disabled states", async () => {
    const jsonField: JsonFieldNode = {
      type: "json",
      name: "specs",
      label: "Thuộc tính kỹ thuật",
      hint: "Chuỗi JSON hợp lệ, tối đa 64 KB.",
    };
    const { container, update } = renderField(JsonField, {
      field: jsonField,
      value: '{"trong_luong_g": 650}',
      ctx: defaultCtx,
    });
    await expectNoAxeViolations(container, "JsonField valid");

    fireEvent.change(screen.getByLabelText("Thuộc tính kỹ thuật"), { target: { value: '{"trong_luong_g": }' } });
    expect(screen.getByText("Nội dung JSON không hợp lệ ở dòng 1, cột 19.")).toBeTruthy();
    await expectNoAxeViolations(container, "JsonField invalid");

    update({ field: { ...jsonField, disabled: true }, value: '{"trong_luong_g": 650}' });
    await expectNoAxeViolations(container, "JsonField disabled");
  });

  it("truncated TextCell with Tooltip passes axe closed, open on focus, copyable, and in DataTable", async () => {
    const user = userEvent.setup();
    const full = "Giao trước 14 giờ, gọi điện cho người nhận khi tới cổng bảo vệ số 2";
    const col: TextColumn = { type: "text", name: "note", label: "Ghi chú", limit: 24, copyable: true };
    const row: Row = { _key: "1", _can: { update: true, delete: false }, note: full };
    const cellCtx = { locale: "vi" as const, timezone: "Asia/Ho_Chi_Minh", text: viText };

    const { unmount } = render(
      <TinoUIProvider>
        <DataTable
          caption="Danh sách đơn hàng"
          mobile="cards"
          columns={[toTableColumn(col, cellCtx)]}
          rows={[row]}
          rowKey={(r) => r._key}
        />
      </TinoUIProvider>,
    );

    await expectNoAxeViolations(document.body, "Truncated TextCell closed");

    const trigger = screen.getByRole("button", { name: full });
    fireEvent.focus(trigger);
    expect(screen.getByRole("tooltip").textContent).toBe(full);
    await expectNoAxeViolations(document.body, "Truncated TextCell open tooltip");
    unmount();

    // Standalone truncated cell without copyable, opened via hover.
    render(
      <TinoUIProvider>
        <TextCell column={{ ...col, copyable: false }} value={full} row={row} ctx={cellCtx} />
      </TinoUIProvider>,
    );
    await user.hover(screen.getByRole("button", { name: full }));
    await expectNoAxeViolations(document.body, "Standalone TextCell hovered tooltip");
  });

  it("disabled_when fields pass axe in locked, unlocked, and 422 error states", async () => {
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
          return json({ message: "Validation failed.", errors: { sale_price: ["Giá khuyến mãi bị khoá."] } }, 422);
        }
        return undefined;
      },
    ];

    const { container } = renderPanel("/admin/products/1/edit", routes);
    await screen.findByLabelText("Lý do ngừng bán");
    await expectNoAxeViolations(container, "disabled_when initial locked");

    await user.click(screen.getByRole("switch", { name: "Đang khuyến mãi" }));
    await expectNoAxeViolations(container, "disabled_when unlocked");

    await user.click(screen.getByRole("switch", { name: "Đang khuyến mãi" }));
    await user.click(screen.getByRole("button", { name: "Lưu" }));
    expect(await screen.findByText("Giá khuyến mãi bị khoá.")).toBeTruthy();
    await expectNoAxeViolations(container, "disabled_when locked with 422");
  });

  it("JsonEntry passes axe with formatted JSON and with empty placeholder", async () => {
    const entry: JsonEntry = {
      type: "json",
      name: "specs",
      label: "Thuộc tính kỹ thuật",
      span: "full",
      placeholder: "Chưa có dữ liệu",
    };
    const entryCtx = { locale: "vi" as const, timezone: "Asia/Ho_Chi_Minh", text: viText };

    const { container, rerender } = render(
      <TinoUIProvider>
        <JsonEntryView entry={entry} value={'{\n  "trong_luong_g": 650\n}'} ctx={entryCtx} />
      </TinoUIProvider>,
    );
    await expectNoAxeViolations(container, "JsonEntry populated");

    rerender(
      <TinoUIProvider>
        <JsonEntryView entry={entry} value={null} ctx={entryCtx} />
      </TinoUIProvider>,
    );
    await expectNoAxeViolations(container, "JsonEntry empty placeholder");
  });
});
