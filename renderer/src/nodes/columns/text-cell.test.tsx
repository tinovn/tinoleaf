import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { vi as viText } from "../../i18n/vi";
import type { Row, TextColumn } from "../../schema";
import { DataTable, TinoUIProvider } from "../../tino-ui";
import { createRouter } from "../../router";
import { createRouterLink } from "../../router-link";
import type { CellContext } from "./cell-props";
import { toTableColumn } from "./index";
import { TextCell, truncateGraphemes } from "./text-cell";

const ctx: CellContext = { text: viText, locale: "vi", timezone: "Asia/Ho_Chi_Minh" };
const row: Row = { _key: "1", _can: { update: true, delete: true } };

const baseColumn: TextColumn = {
  type: "text",
  name: "note",
  label: "Ghi chú",
};

describe("truncateGraphemes", () => {
  it("keeps text unchanged when shorter than or equal to limit", () => {
    expect(truncateGraphemes("Bánh kem", 8)).toEqual({ display: "Bánh kem", truncated: false });
    expect(truncateGraphemes("Bánh kem", 20)).toEqual({ display: "Bánh kem", truncated: false });
    expect(truncateGraphemes("Bánh kem", undefined)).toEqual({ display: "Bánh kem", truncated: false });
  });

  it("leaves no space before the ellipsis when the cut falls after one", () => {
    expect(truncateGraphemes("Giao tại lễ tân toà B", 16)).toEqual({ display: "Giao tại lễ tân\u2026", truncated: true });
  });

  it("truncates NFC Vietnamese text cleanly with an ellipsis", () => {
    const nfc = "Tiếng Việt có dấu".normalize("NFC");
    expect(truncateGraphemes(nfc, 5)).toEqual({ display: "Tiếng\u2026", truncated: true });
  });

  it("truncates NFD Vietnamese text without splitting combining diacritics", () => {
    const nfd = "Tiếng Việt".normalize("NFD");
    const res = truncateGraphemes(nfd, 3);
    expect(res.truncated).toBe(true);
    expect(res.display.normalize("NFC")).toBe("Tiế\u2026");
  });

  it("truncates compound ZWJ, flag, and skin-tone emoji as single grapheme clusters", () => {
    expect(truncateGraphemes("👨‍👩‍👧‍👦 gia đình", 1)).toEqual({ display: "👨‍👩‍👧‍👦\u2026", truncated: true });
    expect(truncateGraphemes("🇻🇳 Việt Nam", 1)).toEqual({ display: "🇻🇳\u2026", truncated: true });
    expect(truncateGraphemes("👍🏽 tốt lắm", 1)).toEqual({ display: "👍🏽\u2026", truncated: true });
  });
});

describe("TextCell with limit", () => {
  it("renders plain text with no tooltip when text fits within limit", () => {
    const { container } = render(
      <TextCell column={{ ...baseColumn, limit: 20 }} value="Giao giờ hành chính" row={row} ctx={ctx} />,
    );
    expect(container.textContent).toBe("Giao giờ hành chính");
    expect(screen.queryByRole("tooltip", { hidden: true })).toBeNull();
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("truncates long text, exposes full accessible name, and opens tooltip on hover and keyboard focus", async () => {
    const user = userEvent.setup();
    const full = "Giao trước 14 giờ, gọi điện cho người nhận khi tới cổng bảo vệ";
    render(<TextCell column={{ ...baseColumn, limit: 20 }} value={full} row={row} ctx={ctx} />);

    const trigger = screen.getByRole("button", { name: full });
    expect(trigger.textContent).toBe("Giao trước 14 giờ, g\u2026");
    expect(trigger.getAttribute("tabindex")).toBe("0");

    const tooltip = screen.getByRole("tooltip", { hidden: true });
    expect(tooltip.textContent).toBe(full);
    expect(tooltip.hidden).toBe(true);
    expect(trigger.getAttribute("aria-describedby")).toBe(tooltip.id);

    // Hover opens and leaving closes.
    await user.hover(trigger);
    expect(tooltip.hidden).toBe(false);
    await user.unhover(trigger);
    expect(tooltip.hidden).toBe(true);

    // Keyboard focus opens and Escape or blur closes.
    await user.tab();
    expect(document.activeElement).toBe(trigger);
    expect(tooltip.hidden).toBe(false);
    await user.keyboard("{Escape}");
    expect(tooltip.hidden).toBe(true);

    // Clicking/tapping focuses the trigger and opens the tooltip (390 px touch flow).
    await user.tab();
    await user.click(trigger);
    expect(document.activeElement).toBe(trigger);
    expect(tooltip.hidden).toBe(false);
  });

  it("copies the full untruncated text when copyable and limit are both set", async () => {
    const user = userEvent.setup();
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText },
      configurable: true,
    });

    const full = "BK-2026-12-16-0001-LONGCODE-99999";
    render(<TextCell column={{ ...baseColumn, label: "Mã đơn", copyable: true, limit: 12 }} value={full} row={row} ctx={ctx} />);

    const trigger = screen.getByRole("button", { name: full });
    expect(trigger.textContent).toBe("BK-2026-12-1\u2026");
    const copyBtn = screen.getByRole("button", { name: "Sao chép mã đơn" });
    await user.click(copyBtn);
    expect(writeText).toHaveBeenCalledWith(full);
  });

  it("keeps truncation and tooltip interactive without triggering row click in mobile card DataTable", async () => {
    const user = userEvent.setup();
    const onRowClick = vi.fn();
    const full = "Ghi chú rất dài để kiểm tra bố cục thẻ di động có mở được chú thích đầy đủ";
    const col: TextColumn = { type: "text", name: "note", label: "Ghi chú", limit: 25 };
    const tableRow: Row = { _key: "1", _can: { update: true, delete: false }, note: full };

    render(
      <DataTable
        caption="Đơn hàng"
        mobile="cards"
        columns={[toTableColumn(col, ctx)]}
        rows={[tableRow]}
        rowKey={(r) => r._key}
        onRowClick={onRowClick}
      />,
    );

    const trigger = screen.getByRole("button", { name: full });
    expect(trigger.textContent).toBe("Ghi chú rất dài để kiểm t\u2026");
    await user.click(trigger);
    expect(screen.getByRole("tooltip").textContent).toBe(full);
    expect(onRowClick).not.toHaveBeenCalled();
  });
});

describe("TextCell with link", () => {
  it("renders a plain anchor with href, aria-hidden icon, and cell text as accessible name", () => {
    const col: TextColumn = { type: "text", name: "code", label: "Mã đơn", link: "page" };
    const linkedRow: Row = {
      _key: "1",
      _can: { update: true, delete: false },
      _urls: { code: "/admin/orders/1" },
      code: "10482",
    };

    render(<TextCell column={col} value="10482" row={linkedRow} ctx={ctx} />);
    const anchor = screen.getByRole("link", { name: "10482" });
    expect(anchor.getAttribute("href")).toBe("/admin/orders/1");
    expect(anchor.hasAttribute("download")).toBe(false);
    const svg = anchor.querySelector("svg");
    expect(svg).toBeTruthy();
    expect(svg?.getAttribute("aria-hidden")).toBe("true");
  });

  it("adds the download attribute when link is download", () => {
    const col: TextColumn = { type: "text", name: "file", label: "Tệp", link: "download" };
    const linkedRow: Row = {
      _key: "1",
      _can: { update: true, delete: false },
      _urls: { file: "/admin/_files/products/1/image_path" },
      file: "banh-kem.jpg",
    };

    render(<TextCell column={col} value="banh-kem.jpg" row={linkedRow} ctx={ctx} />);
    const anchor = screen.getByRole("link", { name: "banh-kem.jpg" });
    expect(anchor.getAttribute("href")).toBe("/admin/_files/products/1/image_path");
    expect(anchor.hasAttribute("download")).toBe(true);
    expect(anchor.querySelector("svg")?.getAttribute("aria-hidden")).toBe("true");
  });

  it.each(["javascript:alert(1)", "//x", "/a b", "/\\evil", "https://evil.test/a", "/a\x00b", ""])(
    "falls back to plain text when _urls contains invalid URL %s",
    (badUrl) => {
      const col: TextColumn = { type: "text", name: "code", label: "Mã đơn", link: "page" };
      const badRow: Row = {
        _key: "1",
        _can: { update: true, delete: false },
        _urls: { code: badUrl },
        code: "10482",
      };

      const { container } = render(<TextCell column={col} value="10482" row={badRow} ctx={ctx} />);
      expect(screen.queryByRole("link")).toBeNull();
      expect(container.textContent).toBe("10482");
    },
  );

  it("falls back to plain text when _urls is missing for the column", () => {
    const col: TextColumn = { type: "text", name: "code", label: "Mã đơn", link: "page" };
    const { container } = render(<TextCell column={col} value="10482" row={row} ctx={ctx} />);
    expect(screen.queryByRole("link")).toBeNull();
    expect(container.textContent).toBe("10482");
  });

  it("bypasses SPA router (does not call navigate) and stops row click in desktop and 390 mobile card DataTable", async () => {
    const user = userEvent.setup();
    const router = createRouter();
    const navigateSpy = vi.spyOn(router, "navigate");
    const onRowClick = vi.fn();
    let seenDefaultPrevented: boolean | null = null;
    const stopJsdomNav = (e: MouseEvent) => {
      seenDefaultPrevented = e.defaultPrevented;
      e.preventDefault();
    };

    const col: TextColumn = { type: "text", name: "code", label: "Mã đơn", mono: true, link: "page" };
    const linkedRow: Row = {
      _key: "1",
      _can: { update: true, delete: false },
      _urls: { code: "/admin/orders/1" },
      code: "10482",
    };

    const { container } = render(
      <TinoUIProvider link={createRouterLink(router)} navigate={router.navigate}>
        <DataTable
          caption="Đơn hàng"
          mobile="cards"
          columns={[toTableColumn(col, ctx)]}
          rows={[linkedRow]}
          rowKey={(r) => r._key}
          rowHref={(r) => `/admin/orders/${r._key}/edit`}
          onRowClick={onRowClick}
        />
      </TinoUIProvider>,
    );
    container.addEventListener("click", stopJsdomNav);

    try {
      const anchor = screen.getByRole("link", { name: "10482" });
      expect(anchor.getAttribute("href")).toBe("/admin/orders/1");
      await user.click(anchor);

      expect(seenDefaultPrevented).toBe(false);
      expect(navigateSpy).not.toHaveBeenCalled();
      expect(onRowClick).not.toHaveBeenCalled();
    } finally {
      container.removeEventListener("click", stopJsdomNav);
    }
  });

  it("combines limit tooltip and copyable with link without nesting a button inside the anchor", () => {
    const full = "banh-kem-dau-20cm-ban-goc-do-phan-giai-cao.jpg";
    const col: TextColumn = {
      type: "text",
      name: "file",
      label: "Ảnh gốc",
      limit: 16,
      copyable: true,
      link: "download",
    };
    const linkedRow: Row = {
      _key: "1",
      _can: { update: true, delete: false },
      _urls: { file: "/admin/_files/products/1/image_path" },
      file: full,
    };

    render(<TextCell column={col} value={full} row={linkedRow} ctx={ctx} />);
    const anchor = screen.getByRole("link", { name: full });
    expect(anchor.getAttribute("href")).toBe("/admin/_files/products/1/image_path");
    expect(anchor.hasAttribute("download")).toBe(true);
    expect(anchor.querySelector("button")).toBeNull();
    expect(screen.getByRole("button", { name: "Sao chép ảnh gốc" })).toBeTruthy();
  });
});
