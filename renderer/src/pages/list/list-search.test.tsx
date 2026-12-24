// List search through the whole app: the accent hint, 300 ms wait, spaces trimmed for the server, `q` kept on the
// URL, and nothing searched while the Vietnamese input method is still building a word.
import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import type { Page } from "../../schema";
import { fixture, json, renderPanel } from "../../test-utils/render-panel";

const wait = (ms: number) => act(() => new Promise((resolve) => setTimeout(resolve, ms)));
const searchBox = () => screen.findByRole("searchbox", { name: "Tìm không cần dấu: sản phẩm, mã sản phẩm" });

describe("list search", () => {
  it("searches 300 ms after typing, trims spaces for the server and keeps q on the URL", async () => {
    const user = userEvent.setup();
    const { router, sent } = renderPanel("/admin/products");
    await user.type(await searchBox(), "  banh kem ");
    await waitFor(() => expect(router.current()).toContain("q="));
    const asked = sent("GET", "_rows/products").map((r) => r.url.searchParams.get("q"));
    expect(asked.filter((q) => q)).toEqual(["banh kem"]);
    expect(new URL(router.current(), "http://panel.test").searchParams.get("q")).toBe("  banh kem ");
  });

  it("asks nothing while the input method composes, then the finished word once", async () => {
    const { sent } = renderPanel("/admin/products");
    const input = await searchBox();
    const searched = () => sent("GET", "_rows/products").filter((r) => r.url.searchParams.get("q"));
    await waitFor(() => expect(sent("GET", "_rows/products").length).toBeGreaterThan(0));

    fireEvent.compositionStart(input);
    fireEvent.change(input, { target: { value: "ba" } });
    await wait(450);
    fireEvent.change(input, { target: { value: "bá" } });
    await wait(450);
    expect(searched()).toHaveLength(0);

    fireEvent.change(input, { target: { value: "bánh" } });
    fireEvent.compositionEnd(input);
    await waitFor(() => expect(searched()).toHaveLength(1));
    expect(searched()[0]!.url.searchParams.get("q")).toBe("bánh");
    await wait(450);
    expect(searched()).toHaveLength(1);
  });

  describe("that fails", () => {
    const WAIT = "Đang chuẩn bị bộ tìm. Thử lại sau ít phút.";
    /** The answer to every search until `ready()`. */
    function open(answer: () => Response) {
      let failing = true;
      const page = structuredClone(fixture("page.shop-products-list")) as Page;
      page.table!.bulk_actions = [{ type: "bulk_delete" }];
      const view = renderPanel("/admin/products", [
        ({ url }) => (url.pathname === "/admin/_schema" && url.searchParams.get("page") === "products" ? json(page) : undefined),
        ({ url }) => (url.pathname === "/admin/_rows/products" && url.searchParams.get("q") && failing ? answer() : undefined),
      ]);
      return { ...view, ready: () => (failing = false) };
    }
    const tick = () => screen.getAllByRole("checkbox", { name: "Chọn hàng" });

    it("shows the text of the app and a button to try again, and nothing of the rows before", async () => {
      const user = userEvent.setup();
      const { ready } = open(() => json({ message: WAIT }, 503, { "X-Tinoleaf-User-Message": "1" }));
      const input = await searchBox();
      await waitFor(() => expect(tick().length).toBeGreaterThan(0));
      await user.click(tick()[0]!);
      expect(screen.getByText("1 đã chọn")).toBeTruthy();

      await user.type(input, "banh");
      expect(await screen.findByText(WAIT)).toBeTruthy();
      expect(screen.queryByText("Không có kết quả")).toBeNull();
      expect(screen.queryByText(/đã chọn/)).toBeNull();
      expect(screen.queryAllByRole("checkbox", { name: "Chọn hàng" })).toEqual([]);
      expect(screen.queryByRole("navigation", { name: /[Pp]hân trang/ })).toBeNull();
      expect(screen.queryByText(/\/ trang/)).toBeNull();

      ready();
      await user.click(screen.getByRole("button", { name: "Thử lại" }));
      await waitFor(() => expect(tick().length).toBeGreaterThan(0));
      expect(screen.queryByText(WAIT)).toBeNull();
    });

    it("keeps the text of any other error to itself", async () => {
      const user = userEvent.setup();
      open(() => json({ message: "SECRET /var/index" }, 503));
      await user.type(await searchBox(), "banh");
      expect(await screen.findByText("Không tải được dữ liệu")).toBeTruthy();
      expect(screen.queryByText(/SECRET/)).toBeNull();
      expect(screen.queryByText("Không có kết quả")).toBeNull();
    });
  });
});
