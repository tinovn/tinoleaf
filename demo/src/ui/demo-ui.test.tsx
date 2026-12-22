// Tests for Demo UI components (`DemoHubPage`, `DemoCustomizer`, global 12-panel appearance sync) and node-type
// coverage across the two reference industries (`phong-kham` + `kinh-doanh`).
import { createRouter } from "@renderer/router";
import type { Field, PanelInfo } from "@renderer/schema";
import { THEME_STORAGE_KEY } from "@renderer/shell/use-theme";
import { appearanceStorageKey, clearAppearance, readStoredAppearance } from "@renderer/theme/appearance";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ALL_DEMO_PANEL_IDS, DEMO_INDUSTRIES } from "../industries/catalog";
import kinhDoanh from "../industries/kinh-doanh";
import phongKham from "../industries/phong-kham";
import { collectFormFields } from "../server/form-validator";
import { DemoCustomizer } from "./demo-customizer";
import { DemoHubPage } from "./demo-hub-page";

afterEach(() => {
  window.localStorage.clear();
  delete document.documentElement.dataset.theme;
  clearAppearance();
  vi.restoreAllMocks();
});

describe("reference industries node coverage (phong-kham + kinh-doanh)", () => {
  it("exercises every column type, field type, entry type, widget type, and chart variant in the renderer", () => {
    const both = [phongKham, kinhDoanh];
    const colTypes = new Set<string>();
    const fieldTypes = new Set<string>();
    const entryTypes = new Set<string>();
    const widgetTypes = new Set<string>();
    const chartVariants = new Set<string>();

    const visitField = (f: Field) => {
      fieldTypes.add(f.type);
      if (f.type === "repeater") {
        for (const sub of f.fields) visitField(sub);
      }
    };

    for (const ind of both) {
      for (const w of ind.dashboard.widgets) {
        widgetTypes.add(w.schema.type);
        if (w.schema.type === "chart") chartVariants.add(w.schema.variant);
      }
      for (const cp of ind.customPages ?? []) {
        for (const w of cp.widgets ?? []) {
          widgetTypes.add(w.schema.type);
          if (w.schema.type === "chart") chartVariants.add(w.schema.variant);
        }
        for (const block of cp.blocks) {
          if (block.type === "table") {
            for (const c of block.table.columns) colTypes.add(c.type);
          } else if (block.type === "form") {
            for (const f of collectFormFields(block.form)) visitField(f);
          }
        }
      }
      for (const res of ind.resources) {
        for (const c of res.table.columns) colTypes.add(c.type);
        for (const f of collectFormFields(res.form)) visitField(f);
        for (const sec of res.infolist?.sections ?? []) {
          for (const e of sec.entries) entryTypes.add(e.type);
        }
        for (const ch of res.listKpis?.spec.charts ?? []) {
          widgetTypes.add(ch.type);
          chartVariants.add(ch.variant);
        }
        for (const ch of res.listKpis?.charts ?? []) {
          widgetTypes.add(ch.schema.type);
          chartVariants.add(ch.schema.variant);
        }
      }
    }

    expect([...colTypes].sort()).toEqual(["badge", "date", "image", "money", "number", "text", "toggle"]);
    expect([...fieldTypes].sort()).toEqual([
      "checkbox_list",
      "date",
      "datetime",
      "file_upload",
      "json",
      "money",
      "multi_select",
      "number",
      "radio",
      "repeater",
      "select",
      "tags",
      "text",
      "textarea",
      "toggle",
    ]);
    expect([...entryTypes].sort()).toEqual([
      "badge",
      "boolean",
      "date",
      "image",
      "json",
      "money",
      "number",
      "text",
    ]);
    expect([...widgetTypes].sort()).toEqual(["chart", "stats", "table"]);
    expect([...chartVariants].sort()).toEqual(["area_hero", "bar", "donut", "grouped_bar", "line"]);
  });
});

describe("DemoHubPage and DemoCustomizer", () => {
  it("renders industry cards on /demo and navigates when clicked", async () => {
    const user = userEvent.setup();
    window.history.replaceState(null, "", "/demo");
    const router = createRouter();

    render(<DemoHubPage industries={DEMO_INDUSTRIES} router={router} />);

    expect(screen.getByRole("heading", { name: /Chọn ngành để trải nghiệm/ })).toBeTruthy();
    expect(screen.getByText(/ngành với dữ liệu mẫu, chạy ngay trong trình duyệt/)).toBeTruthy();
    expect(screen.getByText("Bản dùng thử")).toBeTruthy();
    expect(screen.getByText("Phòng khám đa khoa")).toBeTruthy();
    expect(screen.getByText("Kinh doanh và hợp đồng")).toBeTruthy();

    await user.click(screen.getByRole("link", { name: /Kinh doanh và hợp đồng/ }));
    expect(window.location.pathname).toBe("/demo/kinh-doanh");
  });

  it("persists chosen palette across all 12 demo panel IDs, switches industry, and resets cleanly", async () => {
    const user = userEvent.setup();
    window.history.replaceState(null, "", "/demo/phong-kham");
    const router = createRouter();
    const onSwitchIndustry = vi.fn();
    const onResetAll = vi.fn();

    const panel: PanelInfo = {
      id: "phong-kham",
      path: "/demo/phong-kham",
      brand: { name: "Phòng khám" },
      appearance: { palette: "teal", font: "nunito", corners: "round", user_choice: true },
      locale: "vi",
      timezone: "Asia/Ho_Chi_Minh",
    };

    render(
      <DemoCustomizer
        industries={DEMO_INDUSTRIES}
        activeIndustryId="phong-kham"
        panel={panel}
        router={router}
        onSwitchIndustry={onSwitchIndustry}
        onResetAll={onResetAll}
      />,
    );

    const trigger = screen.getByRole("button", { name: "Đổi ngành, đổi màu" });
    await user.click(trigger);

    const dialog = screen.getByRole("dialog", { name: "Đổi ngành, đổi màu" });
    expect(within(dialog).queryByRole("heading", { name: "Màu và chữ" })).toBeNull();
    await user.click(within(dialog).getByRole("radio", { name: "Cam" }));
    await user.click(within(dialog).getByRole("tab", { name: "Tối" }));

    expect(ALL_DEMO_PANEL_IDS.length).toBeGreaterThanOrEqual(12);
    for (const panelId of ALL_DEMO_PANEL_IDS) {
      expect(readStoredAppearance(panelId).palette).toBe("amber");
    }
    expect(window.localStorage.getItem(THEME_STORAGE_KEY)).toBe("dark");

    // Click another industry in the drawer -> triggers switch to that industry's overview
    await user.click(within(dialog).getByRole("button", { name: "Kinh doanh và hợp đồng" }));
    expect(onSwitchIndustry).toHaveBeenCalledWith("kinh-doanh");

    // Reopen and press reset
    await user.click(trigger);
    const reopened = screen.getByRole("dialog", { name: "Đổi ngành, đổi màu" });
    await user.click(within(reopened).getByRole("button", { name: "Đặt lại dữ liệu và giao diện" }));
    expect(onResetAll).toHaveBeenCalledTimes(1);
    expect(appearanceStorageKey("phong-kham")).toBe("tinoleaf.appearance.phong-kham");
  });
});
