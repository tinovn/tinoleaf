import { createRequire } from "node:module";
import { resolve } from "node:path";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { vi as viText } from "../../i18n/vi";
import type { Row, TextColumn, TextEntry } from "../../schema";
import { DataTable, TinoUIProvider } from "../../tino-ui";
import { createRouter } from "../../router";
import { createRouterLink } from "../../router-link";
import type { EntryContext } from "../entries/entry-props";
import { TextEntryView } from "../entries/text-entry";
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

  it("wraps up to `lines` lines, and offers the whole text only when more lines are needed", async () => {
    const user = userEvent.setup();
    const full = "NGUYEN VAN AN thanh toan hoa don HD 2412 tien thue may chu thang 12 nam 2026";
    let needed = 40;
    vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(40);
    vi.spyOn(HTMLElement.prototype, "scrollHeight", "get").mockImplementation(() => needed);
    const cell = <TextCell column={{ ...baseColumn, lines: 2 }} value={full} row={row} ctx={ctx} />;

    const fitting = render(cell);
    expect(fitting.container.firstElementChild!.className).toContain("md:line-clamp-2");
    expect(screen.queryByRole("button")).toBeNull();
    fitting.unmount();

    needed = 60;
    render(cell);
    await user.tab();
    expect(document.activeElement).toBe(screen.getByRole("button", { name: full }));
    expect(screen.getByRole("tooltip").textContent).toBe(full);
    vi.restoreAllMocks();
  });

  it("lets a code without spaces break on a phone's card, so the card is never wider than the screen", () => {
    const code = "MBVCB7741209TRANMYDUYENCHUYENTIENBANHKEM";
    const { container, rerender } = render(<TextCell column={{ ...baseColumn, limit: 30 }} value={code} row={row} ctx={ctx} />);
    const text = () => container.querySelector("[data-cell-text]")!.className;
    expect(text()).toContain("max-md:wrap-anywhere");
    rerender(<TextCell column={{ ...baseColumn, link: "page" }} value={code} row={{ ...row, _urls: { [baseColumn.name]: "/admin/x" } }} ctx={ctx} />);
    expect(text()).toContain("max-md:wrap-anywhere");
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
    // Ink, underlined on hover, and no icon after the text.
    expect(anchor.className.split(" ")).toEqual(expect.arrayContaining(["text-ink", "font-medium", "hover:underline"]));
    expect(anchor.querySelector("svg")).toBeNull();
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

describe("toTableColumn with description", () => {
  it("renders long descriptions with full title, zero-intrinsic truncation classes, and no extra tab stop", async () => {
    const user = userEvent.setup();
    const onRowClick = vi.fn();
    const longUrl = `https://example.com/${"a".repeat(120)}`;
    const title = "Trang đích chiến dịch mùa thu năm nay";
    const col: TextColumn = {
      type: "text",
      name: "title",
      label: "Tiêu đề",
      description: "target_url",
      limit: 21,
    };
    const tableRow: Row = {
      _key: "1",
      _can: { update: true, delete: false },
      title,
      target_url: longUrl,
    };

    render(
      <DataTable
        caption="Liên kết"
        mobile="cards"
        columns={[toTableColumn(col, ctx)]}
        rows={[tableRow]}
        rowKey={(r) => r._key}
        onRowClick={onRowClick}
      />,
    );

    const desc = screen.getByText(longUrl);
    expect(desc.tagName).toBe("SPAN");
    expect(desc.getAttribute("title")).toBe(longUrl);
    expect(desc.getAttribute("tabindex")).toBeNull();
    expect(desc.className.split(/\s+/)).toEqual(expect.arrayContaining(["block", "w-0", "min-w-full", "truncate"]));

    // Main cell keeps its single tooltip button tab stop; description adds none and still lets row clicks work.
    const buttons = screen.getAllByRole("button");
    expect(buttons).toHaveLength(1);
    expect(buttons[0]?.getAttribute("aria-label")).toBe(title);

    await user.click(desc);
    expect(onRowClick).toHaveBeenCalledTimes(1);
  });

  it("adds no tab stop inside a cell whose main text is not truncated", () => {
    const longEmail = `${"m".repeat(148)}@example.com`;
    const col: TextColumn = {
      type: "text",
      name: "name",
      label: "Khách",
      description: "email",
    };
    const tableRow: Row = {
      _key: "1",
      _can: { update: true, delete: false },
      name: "Nguyễn Minh Anh",
      email: longEmail,
    };

    render(
      <DataTable
        caption="Khách hàng"
        mobile="cards"
        columns={[toTableColumn(col, ctx)]}
        rows={[tableRow]}
        rowKey={(r) => r._key}
      />,
    );

    const desc = screen.getByText(longEmail);
    expect(desc.getAttribute("title")).toBe(longEmail);
    expect(desc.getAttribute("tabindex")).toBeNull();
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("omits the sub line when description is empty, null, or missing", () => {
    const col: TextColumn = {
      type: "text",
      name: "name",
      label: "Khách",
      description: "email",
    };
    const tableCol = toTableColumn(col, ctx);
    const rows: Row[] = [
      { _key: "1", _can: { update: true, delete: false }, name: "Khách rỗng", email: "" },
      { _key: "2", _can: { update: true, delete: false }, name: "Khách null", email: null },
      { _key: "3", _can: { update: true, delete: false }, name: "Khách thiếu" },
    ];

    for (const r of rows) {
      expect(tableCol.sub?.(r)).toBeUndefined();
    }

    const { container } = render(
      <DataTable
        caption="Khách hàng"
        mobile="cards"
        columns={[tableCol]}
        rows={rows}
        rowKey={(r) => r._key}
      />,
    );

    expect(container.querySelectorAll("tbody td .text-ink-3")).toHaveLength(0);
    expect(container.querySelectorAll("tbody td span[title]")).toHaveLength(0);
  });

  it("passes axe WCAG 2.2 AA with long descriptions with and without limit", async () => {
    const longUrl = `https://example.com/${"a".repeat(120)}`;
    const longEmail = `${"m".repeat(148)}@example.com`;
    const cols: TextColumn[] = [
      { type: "text", name: "title", label: "Tiêu đề", description: "target_url", limit: 21 },
      { type: "text", name: "name", label: "Khách", description: "email" },
    ];
    const tableRow: Row = {
      _key: "1",
      _can: { update: true, delete: false },
      title: "Trang đích chiến dịch mùa thu năm nay",
      target_url: longUrl,
      name: "Nguyễn Minh Anh",
      email: longEmail,
    };

    render(
      <TinoUIProvider>
        <DataTable
          caption="Liên kết và khách hàng"
          mobile="cards"
          columns={cols.map((c) => toTableColumn(c, ctx))}
          rows={[tableRow]}
          rowKey={(r) => r._key}
        />
      </TinoUIProvider>,
    );

    const results = await axe.run(document.body, {
      runOnly: { type: "tag", values: WCAG_TAGS },
      rules: { "color-contrast": { enabled: false } },
    });
    const summary = results.violations.map(
      (v) => `${v.id} (${v.impact ?? "unknown"}): ${v.help} [${v.nodes.map((n) => n.target.join(" ")).join(" | ")}]`,
    );
    expect(summary).toEqual([]);
  });
});

describe("TextCell and TextEntryView with link external", () => {
  const url = "https://example.com/bai-viet?id=1";
  const column: TextColumn = { type: "text", name: "note", label: "Bài viết", link: "external" };

  it("opens another site in a new tab, says so, and shows the full address on hover", () => {
    render(<TextCell column={column} value={url} row={{ ...row, _urls: { note: url } }} ctx={ctx} />);
    const link = screen.getByRole("link", { name: `${url} ${viText.opensNewTab}` });
    expect(link.getAttribute("href")).toBe(url);
    expect(link.getAttribute("target")).toBe("_blank");
    expect(link.getAttribute("rel")).toBe("noopener noreferrer");
    expect(link.getAttribute("title")).toBe(url);
    expect(link.querySelector("svg")).not.toBeNull();
  });

  it("keeps the words for screen readers when the text is shortened", () => {
    render(<TextCell column={{ ...column, limit: 12 }} value={url} row={{ ...row, _urls: { note: url } }} ctx={ctx} />);
    expect(screen.getByRole("link", { name: `${url} ${viText.opensNewTab}` }).textContent).toContain("https://exam…");
  });

  it("shows plain text for an address the browser refuses, and for one on a column that did not opt in", () => {
    const bad = "https://user:pass@example.com";
    const { rerender } = render(<TextCell column={column} value={bad} row={{ ...row, _urls: { note: bad } }} ctx={ctx} />);
    expect(screen.queryByRole("link")).toBeNull();
    rerender(<TextCell column={{ ...column, link: "page" }} value={url} row={{ ...row, _urls: { note: url } }} ctx={ctx} />);
    expect(screen.queryByRole("link")).toBeNull();
    expect(screen.getByText(url)).toBeTruthy();
  });

  it("does the same on a view page", () => {
    const entry: TextEntry = { type: "text", name: "note", label: "Bài viết", link: "external" };
    render(<TextEntryView entry={entry} value="Bài giới thiệu" ctx={{ ...ctx, urls: { note: url } } as EntryContext} />);
    const link = screen.getByRole("link", { name: `Bài giới thiệu ${viText.opensNewTab}` });
    expect([link.getAttribute("href"), link.getAttribute("target")]).toEqual([url, "_blank"]);
  });
});
