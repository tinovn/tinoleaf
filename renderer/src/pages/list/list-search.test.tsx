// List search through the whole app: the accent hint, 300 ms wait, spaces trimmed for the server, `q` kept on the
// URL, and nothing searched while the Vietnamese input method is still building a word.
import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { renderPanel } from "../../test-utils/render-panel";

const wait = (ms: number) => act(() => new Promise((resolve) => setTimeout(resolve, ms)));
const searchBox = () => screen.findByRole("searchbox", { name: "Tìm sản phẩm hoặc mã sản phẩm, không cần dấu" });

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
});
