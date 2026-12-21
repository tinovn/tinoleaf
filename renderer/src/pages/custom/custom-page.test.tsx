// Custom pages (`page.kind = "custom"`, schema v1.14) Vitest + axe WCAG 2.2 AA suite:
// - Renders widget groups, embedded resource-backed PageTables, standalone PageForms, and custom header actions.
// - Two PageTable blocks on the same page paginate independently in local state without touching the URL or each other.
// - PageForm with `can_save === false` disables every control, hides the Save button, and shows the read-only note.
// - PageForm with `can_save === true` sends full PUT payload, maps 422 validation errors per field, and fires toasts.
// - Cluster sub-navigation highlights custom pages (`aria-current="page"`), and empty `blocks` shows EmptyState.
import { createRequire } from "node:module";
import { resolve } from "node:path";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it } from "vitest";
import type { CustomPageTableBlock, Page, RecordData, Rows, StatsData } from "../../schema";
import { fixture, json, renderPanel } from "../../test-utils/render-panel";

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
    rules: { "color-contrast": { enabled: false } },
  });
  const summary = results.violations.map(
    (v) => `${v.id} (${v.impact ?? "unknown"}): ${v.help} [${v.nodes.map((n) => n.target.join(" ")).join(" | ")}]`,
  );
  expect(summary, `${name}:\n${summary.join("\n")}`).toEqual([]);
}

const shiftStats: StatsData = {
  stats: [
    { label: "Đơn mới trong ca", value: 3, format: "number", icon: "clipboard", color: "info" },
    { label: "Tồn kho sắp hết", value: 2, format: "number", icon: "cube", color: "warning" },
    { label: "Doanh thu hôm nay", value: 2_850_000, format: "money", currency: "VND", icon: "coins", color: "success" },
  ],
};

function makeOrderRows(page: number, total: number, prefix: string): Rows {
  const perPage = 10;
  const lastPage = Math.max(1, Math.ceil(total / perPage));
  const start = (page - 1) * perPage + 1;
  const count = Math.max(0, Math.min(perPage, total - (page - 1) * perPage));
  const data = Array.from({ length: count }, (_, i) => {
    const n = start + i;
    return {
      _key: String(n),
      _can: { view: true, update: false, delete: false },
      code: `${prefix}-${String(n).padStart(3, "0")}`,
      "customer.name": `Khách ${n}`,
      total: 150_000 * n,
    };
  });
  return {
    data,
    current_page: page,
    last_page: lastPage,
    per_page: perPage,
    total,
    from: count > 0 ? start : null,
    to: count > 0 ? start + count - 1 : null,
  };
}

const initialHandoverRecord: RecordData = {
  key: "handover-note",
  data: {
    shift: "morning",
    note: "Bàn giao đầu ca sáng",
  },
  can: { update: true, delete: false },
};

describe("CustomPageView (kind = custom)", () => {
  beforeEach(() => {
    window.history.replaceState(null, "", "/");
  });

  it("renders widgets, table, form, runs header action, saves form via PUT, and passes axe WCAG 2.2 AA", async () => {
    const user = userEvent.setup();
    const pageDoc = structuredClone(fixture("page.shop-shift-ops-custom")) as Page;
    let storedForm: RecordData = structuredClone(initialHandoverRecord);

    const view = renderPanel("/admin/shift-ops", [
      (r) => {
        if (r.url.pathname === "/admin/_schema" && r.url.searchParams.get("page") === "shift-ops") {
          return json(pageDoc);
        }
        if (r.url.pathname === "/admin/_widgets/shift-summary") {
          return json(shiftStats);
        }
        if (r.url.pathname === "/admin/_pages/shift-ops/_tables/urgent-orders") {
          const p = Number(r.url.searchParams.get("page") ?? "1");
          return json(makeOrderRows(p, 3, "DH"));
        }
        if (r.url.pathname === "/admin/_pages/shift-ops/_forms/handover-note" && r.method === "GET") {
          return json(storedForm);
        }
        if (r.url.pathname === "/admin/_pages/shift-ops/_forms/handover-note" && r.method === "PUT") {
          const body = r.body as Record<string, unknown>;
          if (body.note === "NGẮN") {
            return json({ message: "Dữ liệu không hợp lệ.", errors: { note: ["Nội dung bàn giao quá ngắn."] } }, 422);
          }
          storedForm = {
            ...storedForm,
            data: {
              shift: String(body.shift ?? "morning"),
              note: String(body.note ?? ""),
            },
          };
          return json({
            notification: { status: "success", title: "Đã lưu sổ bàn giao ca" },
          });
        }
        if (r.url.pathname === "/admin/_pages/shift-ops/_actions/ping-kitchen" && r.method === "POST") {
          return json({
            notification: { status: "info", title: "Đã gửi nhắc nhở tới quầy bếp" },
          });
        }
        return undefined;
      },
    ]);

    expect(await screen.findByRole("heading", { name: "Vận hành ca" })).toBeTruthy();
    expect(screen.getByText("Đơn cần xử lý ngay trong ca và sổ bàn giao giữa các ca trực.")).toBeTruthy();

    // Sidebar highlights "Vận hành ca" as current page.
    const mainNav = screen.getByRole("navigation", { name: "Menu chính" });
    const shiftNav = within(mainNav).getByRole("link", { name: /Vận hành ca/ });
    expect(shiftNav.getAttribute("aria-current")).toBe("page");

    // 1. Widgets block loaded.
    expect(await screen.findByText("Đơn mới trong ca")).toBeTruthy();
    expect(screen.getByText("Doanh thu hôm nay")).toBeTruthy();

    // 2. Embedded PageTable loaded with ViewAction menu pointing to /admin/orders/1.
    expect(await screen.findByText("DH-001")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Thao tác cho DH-001" })).toBeTruthy();

    // 3. Embedded PageForm loaded initial values.
    const noteField = (await screen.findByLabelText(/Nội dung bàn giao/)) as HTMLTextAreaElement;
    expect(noteField.value).toBe("Bàn giao đầu ca sáng");

    // Axe WCAG 2.2 AA check across the whole rendered custom page.
    await expectNoAxeViolations(view.container, "custom page shift-ops");

    // 4. Custom header action runs via POST /admin/_pages/shift-ops/_actions/ping-kitchen.
    await user.click(screen.getByRole("button", { name: "Nhắc bếp nhận đơn" }));
    expect(await screen.findByText("Đã gửi nhắc nhở tới quầy bếp")).toBeTruthy();
    expect(view.sent("POST", "_pages/shift-ops/_actions/ping-kitchen")).toHaveLength(1);

    // 5. Server 422 validation error attaches to `note` without losing the unchanged `shift` value in PUT payload.
    await user.clear(noteField);
    await user.type(noteField, "NGẮN");
    await user.click(screen.getByRole("button", { name: "Lưu bàn giao" }));

    expect(await screen.findByText("Nội dung bàn giao quá ngắn.")).toBeTruthy();
    const firstPut = view.sent("PUT", "_pages/shift-ops/_forms/handover-note")[0]!;
    expect(firstPut.body).toEqual({ shift: "morning", note: "NGẮN" });

    // 6. Valid PUT saves and triggers toast notification.
    await user.clear(noteField);
    await user.type(noteField, "Đã kiểm đủ nguyên liệu cho ca chiều.");
    await user.click(screen.getByRole("button", { name: "Lưu bàn giao" }));

    expect(await screen.findByText("Đã lưu sổ bàn giao ca")).toBeTruthy();
    const secondPut = view.sent("PUT", "_pages/shift-ops/_forms/handover-note")[1]!;
    expect(secondPut.body).toEqual({
      shift: "morning",
      note: "Đã kiểm đủ nguyên liệu cho ca chiều.",
    });

    // 7. Row action "Xem" navigates to the target resource's canonical view route /admin/orders/1.
    await user.click(screen.getByRole("button", { name: "Thao tác cho DH-001" }));
    await user.click(await screen.findByRole("menuitem", { name: "Xem" }));
    await waitFor(() => expect(view.router.current()).toBe("/admin/orders/1"));
  });

  it("paginates two PageTable blocks independently without clobbering each other or the URL", async () => {
    const user = userEvent.setup();
    const baseDoc = structuredClone(fixture("page.shop-shift-ops-custom")) as Page;
    const firstTable = baseDoc.blocks!.find((b): b is CustomPageTableBlock => b.type === "table")!;
    const secondTable: CustomPageTableBlock = {
      ...structuredClone(firstTable),
      id: "packing-orders",
      title: "Đơn chờ đóng gói",
    };
    const twoTablesDoc: Page = {
      ...baseDoc,
      blocks: [firstTable, secondTable],
    };

    renderPanel("/admin/shift-ops", [
      (r) => {
        if (r.url.pathname === "/admin/_schema" && r.url.searchParams.get("page") === "shift-ops") {
          return json(twoTablesDoc);
        }
        if (r.url.pathname === "/admin/_pages/shift-ops/_tables/urgent-orders") {
          const p = Number(r.url.searchParams.get("page") ?? "1");
          return json(makeOrderRows(p, 15, "URG"));
        }
        if (r.url.pathname === "/admin/_pages/shift-ops/_tables/packing-orders") {
          const p = Number(r.url.searchParams.get("page") ?? "1");
          return json(makeOrderRows(p, 15, "PCK"));
        }
        return undefined;
      },
    ]);

    expect(await screen.findByText("URG-001")).toBeTruthy();
    expect(await screen.findByText("PCK-001")).toBeTruthy();

    // Advance ONLY the first table ("Đơn chờ xác nhận") to page 2.
    const urgentCard = screen.getByRole("heading", { name: "Đơn chờ xác nhận" }).closest("section")!;
    const urgentNext = within(urgentCard).getByRole("button", { name: /Trang sau/ });
    await user.click(urgentNext);

    // First table shows page 2 (URG-011), while second table stays on page 1 (PCK-001), and URL has no ?page=2!
    expect(await screen.findByText("URG-011")).toBeTruthy();
    expect(screen.queryByText("URG-001")).toBeNull();
    expect(screen.getByText("PCK-001")).toBeTruthy();
    expect(window.location.search).toBe("");
  });

  it("disables all inputs, hides Save button, and shows read-only notice when can_save is false", async () => {
    const pageDoc = structuredClone(fixture("page.shop-shift-ops-custom")) as Page;
    pageDoc.blocks = pageDoc.blocks!.filter((b) => b.type === "form").map((b) =>
      b.type === "form" ? { ...b, can_save: false } : b,
    );

    renderPanel("/admin/shift-ops", [
      (r) => {
        if (r.url.pathname === "/admin/_schema" && r.url.searchParams.get("page") === "shift-ops") {
          return json(pageDoc);
        }
        if (r.url.pathname === "/admin/_pages/shift-ops/_forms/handover-note") {
          return json({ ...initialHandoverRecord, can: { update: false, delete: false } });
        }
        return undefined;
      },
    ]);

    const noteField = (await screen.findByLabelText(/Nội dung bàn giao/)) as HTMLTextAreaElement;
    expect(noteField.disabled).toBe(true);
    expect(screen.queryByRole("button", { name: "Lưu bàn giao" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Lưu thay đổi" })).toBeNull();
    expect(screen.getByText("Bạn chỉ có quyền xem mục này.")).toBeTruthy();
  });

  it("shows empty blocks state and highlights active custom page inside a cluster", async () => {
    const emptyClusterPage: Page = {
      ...(structuredClone(fixture("page.shop-shift-ops-custom")) as Page),
      actions: undefined,
      blocks: [],
      cluster: {
        slug: "cai-dat",
        label: "Cài đặt",
        icon: "gear",
        sections: [
          {
            label: "Vận hành",
            items: [{ label: "Vận hành ca", page: "shift-ops", icon: "activity" }],
          },
        ],
      },
    };

    renderPanel("/admin/shift-ops", [
      (r) => {
        if (r.url.pathname === "/admin/_schema" && r.url.searchParams.get("page") === "shift-ops") {
          return json(emptyClusterPage);
        }
        return undefined;
      },
    ]);

    expect(await screen.findByText("Trang này chưa có nội dung hiển thị.")).toBeTruthy();
    await waitFor(() => {
      const clusterNav = screen.getByRole("navigation", { name: "Cài đặt" });
      const activeItem = within(clusterNav).getByRole("link", { name: /Vận hành ca/ });
      expect(activeItem.getAttribute("aria-current")).toBe("page");
    });
  });
});
