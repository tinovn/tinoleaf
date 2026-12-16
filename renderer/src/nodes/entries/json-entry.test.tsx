import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { vi as viText } from "../../i18n/vi";
import { InfolistView } from "../../pages/view-page";
import type { Infolist, InfolistRecord, JsonEntry, Page } from "../../schema";
import { fixture, json, renderPanel, type Route } from "../../test-utils/render-panel";
import { TinoUIProvider } from "../../tino-ui";
import type { EntryContext } from "./entry-props";
import { JsonEntryView } from "./json-entry";

const ctx: EntryContext = { locale: "vi", timezone: "Asia/Ho_Chi_Minh", text: viText };

const entry: JsonEntry = {
  type: "json",
  name: "specs",
  label: "Thuộc tính kỹ thuật",
  span: "full",
  placeholder: "Chưa khai báo thuộc tính",
};

describe("JsonEntryView", () => {
  it("renders formatted JSON inside bare CodeBlock with horizontal scroll, focusable pre, and copy button", async () => {
    const user = userEvent.setup();
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText },
      configurable: true,
    });

    const sample = '{\n  "long_url": "https://example.invalid/' + "a".repeat(160) + '"\n}';
    const { container } = render(
      <TinoUIProvider>
        <JsonEntryView entry={entry} value={sample} ctx={ctx} />
      </TinoUIProvider>,
    );

    const figure = container.querySelector("figure");
    expect(figure).toBeTruthy();
    expect(figure?.className).toContain("[&_pre]:overflow-x-auto");
    expect(figure?.className).toContain("[&_pre]:whitespace-pre");
    expect(figure?.className).toContain("min-w-0");

    const pre = container.querySelector("pre");
    expect(pre).toBeTruthy();
    expect(pre?.tabIndex).toBe(0);
    expect(pre?.textContent).toBe(sample);
    expect(screen.getByText("json")).toBeTruthy();

    await user.click(screen.getByRole("button", { name: "Sao chép" }));
    expect(writeText).toHaveBeenCalledWith(sample);
  });

  it("renders placeholder or em-dash when value is null, undefined, or empty", () => {
    const { rerender } = render(<JsonEntryView entry={entry} value={null} ctx={ctx} />);
    expect(screen.getByText("Chưa khai báo thuộc tính")).toBeTruthy();
    expect(document.querySelector("pre")).toBeNull();

    rerender(<JsonEntryView entry={{ ...entry, placeholder: undefined }} value={null} ctx={ctx} />);
    expect(screen.getByText("—")).toBeTruthy();

    rerender(<JsonEntryView entry={{ ...entry, placeholder: undefined }} value="" ctx={ctx} />);
    expect(screen.getByText("—")).toBeTruthy();
  });

  it("keeps HTML-looking strings inside JSON as plain text", () => {
    const raw = '{"payload": "<img src=x onerror=alert(1)>"}';
    const { container } = render(
      <TinoUIProvider>
        <JsonEntryView entry={entry} value={raw} ctx={ctx} />
      </TinoUIProvider>,
    );
    expect(container.querySelector("img")).toBeNull();
    expect(container.querySelector("code")?.textContent).toBe(raw);
  });

  it("stacks json entries cleanly in 1-column infolist sections and renders v1.7 view fixture", async () => {
    const singleCol: Infolist = {
      columns: 1,
      sections: [{ title: "Chi tiết", entries: [entry] }],
    };
    const { container, unmount } = render(
      <TinoUIProvider>
        <InfolistView infolist={singleCol} data={{ specs: '{\n  "ok": true\n}' }} ctx={ctx} />
      </TinoUIProvider>,
    );
    const dd = container.querySelector("dd");
    expect(dd?.className).toContain("w-full");
    expect(dd?.className).not.toContain("text-right");
    unmount();

    const viewPage = fixture("page.shop-product-view-json") as Page;
    const rec = fixture("infolist-record.shop-product-json") as InfolistRecord;
    const routes: Route[] = [
      (req) => {
        if (req.url.pathname === "/admin/_schema" && req.url.searchParams.get("page") === "products/1") {
          return json(viewPage);
        }
        if (req.url.pathname === "/admin/_infolist/products/1") {
          return json(rec);
        }
        return undefined;
      },
    ];
    renderPanel("/admin/products/1", routes);
    expect(await screen.findByText("Thuộc tính kỹ thuật")).toBeTruthy();
    expect(screen.getByText(/Ngăn mát 2–6°C/)).toBeTruthy();
    expect(screen.getByText("Trống")).toBeTruthy();
  });
});
