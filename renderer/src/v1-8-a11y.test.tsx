// Accessibility (axe-core WCAG 2.2 AA) checks for v1.8 UI additions:
// - RepeaterField (2-level expanded, collapsed card, and actively keyboard-dragging with aria-pressed="true")
// - Reorderable DataTable (drag handles visible, actively dragging, and blocked hint state)
import { createRequire } from "node:module";
import { resolve } from "node:path";
import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { formExtrasLoader } from "./lazy/loaders";
import type { Page, RecordData, Rows } from "./schema";
import { fixture, json, renderPanel, type Route } from "./test-utils/render-panel";

await formExtrasLoader.load();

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

describe("v1.8 axe accessibility", () => {
  it("2-level Repeater passes axe when expanded, collapsed, and dragging", async () => {
    const user = userEvent.setup();
    const editPage = fixture("page.shop-products-edit-option-groups") as Page;
    const record = fixture("record.shop-product-option-groups") as RecordData;
    const routes: Route[] = [
      (r) => {
        if (r.url.pathname === "/admin/_schema" && r.url.searchParams.get("page") === "products/1/edit") {
          return json(editPage);
        }
        if (r.method === "GET" && r.url.pathname === "/admin/_records/products/1") {
          return json(record);
        }
        return undefined;
      },
    ];

    const { container } = renderPanel("/admin/products/1/edit", routes);
    await screen.findByText("Kích cỡ");
    await expectNoAxeViolations(container, "Repeater 2-level expanded");

    // Collapse the 3rd group card.
    await user.click(screen.getByRole("button", { name: "Thu gọn: Lời chúc trên bánh" }));
    await expectNoAxeViolations(container, "Repeater with collapsed card");

    // Pick up the 1st group card with Space (active keyboard drag state).
    const handle = screen.getByRole("button", { name: "Sắp xếp mục 1: Kích cỡ" });
    handle.focus();
    await user.keyboard(" ");
    expect(handle.getAttribute("aria-pressed")).toBe("true");
    await expectNoAxeViolations(container, "Repeater actively dragging");
  }, 15_000);

  it("reorderable DataTable passes axe with drag handles, during drag, and in blocked-hint state", async () => {
    const user = userEvent.setup();
    const page = fixture("page.shop-categories-reorderable") as Page;
    const rows: Rows = {
      current_page: 1,
      last_page: 1,
      per_page: 25,
      from: 1,
      to: 3,
      total: 3,
      data: [
        { _key: "1", _can: { update: true, delete: true }, name: "Bánh kem", slug: "banh-kem" },
        { _key: "2", _can: { update: true, delete: true }, name: "Bánh mì", slug: "banh-mi" },
        { _key: "3", _can: { update: false, delete: false }, name: "Bánh ngọt", slug: "banh-ngot" },
      ],
    };
    const routes: Route[] = [
      (r) => {
        if (r.url.pathname === "/admin/_schema" && r.url.searchParams.get("page") === "categories") {
          return json(page);
        }
        if (r.method === "GET" && r.url.pathname === "/admin/_rows/categories") {
          return json(rows);
        }
        return undefined;
      },
    ];

    const { container, unmount } = renderPanel("/admin/categories", routes);
    const handle = await screen.findByRole("button", { name: "Sắp xếp mục 1: Bánh kem" });
    await expectNoAxeViolations(container, "Reorderable table ready");

    handle.focus();
    await user.keyboard(" ");
    expect(handle.getAttribute("aria-pressed")).toBe("true");
    await expectNoAxeViolations(container, "Reorderable table dragging");
    unmount();

    const blocked = renderPanel("/admin/categories?sort=name&dir=asc", routes);
    await screen.findByText("Bỏ tìm kiếm, bộ lọc và sắp xếp để đổi thứ tự.");
    await expectNoAxeViolations(blocked.container, "Reorderable table blocked hint");
  }, 15_000);
});
