import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { buildExportCsvParams } from "./actions/export-csv";
import { vi as viText } from "./i18n/vi";
import type { CellContext } from "./nodes/columns/cell-props";
import { DateCell } from "./nodes/columns/date-cell";
import { MoneyCell } from "./nodes/columns/money-cell";
import { TextCell } from "./nodes/columns/text-cell";
import { DateEntryView } from "./nodes/entries/date-entry";
import { MoneyEntryView } from "./nodes/entries/money-entry";
import { DateField } from "./nodes/fields/date-field";
import { MoneyField } from "./nodes/fields/money-field";
import { TextField } from "./nodes/fields/text-field";
import type { ListState } from "./pages/list/use-list-params";
import type { Page, Row } from "./schema";
import { fixture, json, renderPanel } from "./test-utils/render-panel";
import { TinoUIProvider } from "./tino-ui";
import { loadDateTimePanels } from "./tino-ui/components/datetime-panels-loader";

await loadDateTimePanels();

const baseCellCtx: CellContext = {
  text: viText,
  locale: "vi",
  timezone: "Asia/Ho_Chi_Minh",
};

const baseRow: Row = { _key: "1", _can: { update: true, delete: true } };

afterEach(() => {
  vi.restoreAllMocks();
});

describe("Vietnam localization UI (schema v1.19)", () => {
  it("renders money in words on MoneyColumn (default vs compact density), MoneyEntry, and MoneyField", () => {
    const col = { type: "money" as const, name: "total", label: "Tổng", currency: "VND", in_words: true as const };

    const defaultCell = render(<MoneyCell column={col} value={505_000} row={baseRow} ctx={baseCellCtx} />);
    expect(defaultCell.container.textContent).toContain("505.000\u00a0đ");
    expect(defaultCell.container.textContent).toContain("Năm trăm lẻ năm nghìn đồng");
    defaultCell.unmount();

    const compactCell = render(
      <MoneyCell column={col} value={505_000} row={baseRow} ctx={{ ...baseCellCtx, density: "compact" }} />,
    );
    expect(compactCell.container.textContent).toBe("505.000\u00a0đ");
    expect(compactCell.container.querySelector("[title]")?.getAttribute("title")).toBe("Năm trăm lẻ năm nghìn đồng");
    compactCell.unmount();

    const entry = render(
      <MoneyEntryView
        entry={{ type: "money", name: "total", label: "Tổng", currency: "VND", in_words: true }}
        value={21_015_000}
        ctx={{ locale: "vi", timezone: "Asia/Ho_Chi_Minh", text: viText }}
      />,
    );
    expect(entry.container.textContent).toContain("Hai mươi mốt triệu không trăm mười lăm nghìn đồng");
    entry.unmount();

    const field = render(
      <TinoUIProvider>
        <MoneyField
          field={{ type: "money", name: "price", label: "Giá bán", currency: "VND", min: 0, in_words: true }}
          value={24_000}
          onChange={() => {}}
          onBlur={() => {}}
          ids={{ control: "price-ctl", hint: "price-hint", error: "price-err" }}
          ctx={{ locale: "vi", timezone: "Asia/Ho_Chi_Minh", text: viText, resource: "products", labels: {} }}
        />
      </TinoUIProvider>,
    );
    expect(field.container.textContent).toContain("Hai mươi tư nghìn đồng");
    field.unmount();
  });

  it("renders UTC+7 lunar dates on DateColumn, DateEntry, and DateField calendar cells", async () => {
    const user = userEvent.setup();
    // 2025-01-28T18:30:00Z = 2025-01-29 01:30 in Asia/Ho_Chi_Minh -> 01/01 ÂL
    const dtCol = { type: "date" as const, name: "placed_at", label: "Đặt lúc", format: "datetime" as const, lunar: true as const };
    const cell = render(<DateCell column={dtCol} value="2025-01-28T18:30:00Z" row={baseRow} ctx={baseCellCtx} />);
    expect(cell.container.textContent).toContain("29/01/2025");
    // The calendar maths are their own chunk: the date shows at once, the lunar line when the chunk arrives.
    await waitFor(() => expect(cell.container.textContent).toContain("01/01 ÂL"));
    cell.unmount();

    const entry = render(
      <DateEntryView
        entry={{ type: "date", name: "placed_at", label: "Đặt lúc", format: "date", lunar: true }}
        value="2026-11-09"
        ctx={{ locale: "vi", timezone: "Asia/Ho_Chi_Minh", text: viText }}
      />,
    );
    expect(entry.container.textContent).toContain("09/11/2026");
    expect(entry.container.textContent).toContain("01/10 ÂL");
    entry.unmount();

    const picker = render(
      <TinoUIProvider>
        <DateField
          field={{ type: "date", name: "due_on", label: "Ngày hẹn", lunar: true }}
          value="2025-01-29"
          onChange={() => {}}
          onBlur={() => {}}
          ids={{ control: "due-ctl", hint: "due-hint", error: "due-err" }}
          ctx={{ locale: "vi", timezone: "Asia/Ho_Chi_Minh", text: viText, resource: "orders", labels: {} }}
        />
      </TinoUIProvider>,
    );
    expect(picker.container.textContent).toContain("Âm lịch: Ngày 01 tháng 01 năm Ất Tỵ");
    const openBtn = picker.container.querySelector("button")!;
    await user.click(openBtn);
    await waitFor(() => {
      const subs = document.body.querySelectorAll('[data-day-sub="true"]');
      expect(subs.length).toBeGreaterThan(20);
      const texts = Array.from(subs, (el) => el.textContent);
      expect(texts).toContain("1/1");
    });
    picker.unmount();
  });

  it("applies tabular-nums without tooltip on masked TextColumn and tel/numeric hints without client validation on TextField", () => {
    const maskedCell = render(
      <TinoUIProvider>
        <TextCell
          column={{ type: "text", name: "id_card", label: "Số căn cước", mono: true, masked: true, limit: 6 }}
          value="********1234"
          row={baseRow}
          ctx={baseCellCtx}
        />
      </TinoUIProvider>,
    );
    const span = maskedCell.container.querySelector(".tabular-nums");
    expect(span).not.toBeNull();
    // Masked column suppresses the truncated tooltip button so it never repeats or highlights masked text.
    expect(maskedCell.container.querySelector("button")).toBeNull();
    maskedCell.unmount();

    const phoneField = render(
      <TinoUIProvider>
        <TextField
          field={{ type: "text", name: "phone", label: "Điện thoại", vn_format: "phone" }}
          value="anything-sent-to-server"
          onChange={() => {}}
          onBlur={() => {}}
          ids={{ control: "ph-ctl", hint: "ph-hint", error: "ph-err" }}
          ctx={{ locale: "vi", timezone: "Asia/Ho_Chi_Minh", text: viText, resource: "customers", labels: {} }}
        />
      </TinoUIProvider>,
    );
    const phoneInput = phoneField.container.querySelector("input")!;
    expect(phoneInput.getAttribute("type")).toBe("tel");
    expect(phoneInput.value).toBe("anything-sent-to-server");
    phoneField.unmount();

    const idField = render(
      <TinoUIProvider>
        <TextField
          field={{ type: "text", name: "id_card", label: "Số căn cước", vn_format: "cccd" }}
          value="079 201 001234"
          onChange={() => {}}
          onBlur={() => {}}
          ids={{ control: "id-ctl", hint: "id-hint", error: "id-err" }}
          ctx={{ locale: "vi", timezone: "Asia/Ho_Chi_Minh", text: viText, resource: "customers", labels: {} }}
        />
      </TinoUIProvider>,
    );
    expect(idField.container.querySelector("input")!.getAttribute("inputmode")).toBe("numeric");
    idField.unmount();
  });

  it("shows masked vs unmasked CSV menu only when can_export_unmasked is true and sends ?unmasked=1", async () => {
    const baseState: ListState = {
      page: 1,
      pageSize: 25,
      cursor: null,
      sort: null,
      filters: {},
      q: "",
    };
    expect(buildExportCsvParams(baseState, undefined, undefined, true)).toEqual({ unmasked: true });
    expect(buildExportCsvParams(baseState, ["7"], undefined, true)).toEqual({ ids: ["7"], unmasked: true });

    const user = userEvent.setup();
    vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:vn-csv");
    vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});

    const basePage = fixture("page.shop-orders-csv") as Page;
    const unmaskedPage: Page = {
      ...basePage,
      table: {
        ...basePage.table!,
        csv_export: {
          ...basePage.table!.csv_export!,
          can_export_unmasked: true,
        },
      },
    };

    const exportedUrls: string[] = [];
    renderPanel("/admin/orders", [
      (req) =>
        req.method === "GET" && req.url.pathname === "/admin/_schema" && req.url.searchParams.get("page") === "orders"
          ? json(unmaskedPage)
          : undefined,
      (req) =>
        req.method === "GET" && req.url.pathname === "/admin/_rows/orders"
          ? json(fixture("rows.shop-orders"))
          : undefined,
      (req) => {
        if (req.method === "GET" && req.url.pathname === "/admin/_export/orders") {
          exportedUrls.push(req.url.pathname + req.url.search);
          return new Response("\ufeffa,b\r\n1,2\r\n", {
            status: 200,
            headers: { "Content-Type": "text/csv; charset=utf-8" },
          });
        }
        return undefined;
      },
    ]);

    const exportTrigger = await screen.findByRole("button", { name: "Xuất CSV" });
    expect(exportTrigger.getAttribute("aria-haspopup")).toBe("menu");
    await user.click(exportTrigger);

    const maskedItem = await screen.findByRole("menuitem", { name: "Xuất CSV (đã che dữ liệu nhạy cảm)" });
    const unmaskedItem = screen.getByRole("menuitem", { name: "Xuất CSV (dữ liệu gốc)" });
    expect(unmaskedItem).toBeTruthy();

    await user.click(maskedItem);
    await waitFor(() => expect(exportedUrls).toHaveLength(1));
    expect(exportedUrls[0]).toMatch(/^\/admin\/_export\/orders(\?|$)/);
    expect(exportedUrls[0]).not.toContain("unmasked=");

    await user.click(screen.getByRole("button", { name: "Xuất CSV" }));
    await user.click(await screen.findByRole("menuitem", { name: "Xuất CSV (dữ liệu gốc)" }));
    await waitFor(() => expect(exportedUrls).toHaveLength(2));
    expect(exportedUrls[1]).toContain("unmasked=1");
  });
});
