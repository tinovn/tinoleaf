// Tests for ImageEntry: single image URL building (`{panel.path}/_files/{resource}/{key}/{field}`), multiple image
// grid (`?index=i`), Dialog lightbox open/close & navigation, empty-value dash fallback, and EntryNode registration.
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { vi as viText } from "../../i18n/vi";
import type { ImageEntry } from "../../schema";
import { TinoUIProvider } from "../../tino-ui";
import { EntryNode, type EntryContext } from "./index";

const baseCtx: EntryContext = {
  locale: "vi",
  timezone: "Asia/Ho_Chi_Minh",
  text: viText,
  panelPath: "/admin",
  resource: "products",
  recordKey: "12",
};

const singleEntry: ImageEntry = {
  type: "image",
  name: "image_path",
  label: "Ảnh sản phẩm",
};

const multiEntry: ImageEntry = {
  type: "image",
  name: "gallery",
  label: "Thư viện ảnh",
  multiple: true,
};

function renderEntry(entry: ImageEntry, value: string | string[] | null | undefined, ctx: EntryContext = baseCtx) {
  return render(
    <TinoUIProvider>
      <EntryNode entry={entry} value={value} ctx={ctx} />
    </TinoUIProvider>,
  );
}

describe("ImageEntry", () => {
  it("renders a single rounded image built from the _files contract and opens a Dialog on click", async () => {
    const user = userEvent.setup();
    const { container } = renderEntry(singleEntry, "products/covers/cake.webp");

    const trigger = screen.getByRole("button", { name: "Xem ảnh lớn: Ảnh sản phẩm" });
    const thumb = trigger.querySelector("img") as HTMLImageElement;
    expect(thumb.getAttribute("src")).toBe("/admin/_files/products/12/image_path");
    expect(thumb.getAttribute("loading")).toBe("lazy");
    expect(container.querySelectorAll("object, embed, iframe").length).toBe(0);

    await user.click(trigger);
    const dialog = await screen.findByRole("dialog", { name: "Ảnh sản phẩm" });
    const fullImg = within(dialog).getByRole("img", { name: "Ảnh sản phẩm" }) as HTMLImageElement;
    expect(fullImg.getAttribute("src")).toBe("/admin/_files/products/12/image_path");

    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("renders an image grid with ?index=i for multiple images and navigates inside the Dialog", async () => {
    const user = userEvent.setup();
    renderEntry(multiEntry, ["products/gallery/1.webp", "products/gallery/2.webp", "products/gallery/3.webp"]);

    const firstBtn = screen.getByRole("button", { name: "Xem ảnh lớn: Thư viện ảnh (1/3)" });
    const secondBtn = screen.getByRole("button", { name: "Xem ảnh lớn: Thư viện ảnh (2/3)" });
    const thirdBtn = screen.getByRole("button", { name: "Xem ảnh lớn: Thư viện ảnh (3/3)" });

    expect(firstBtn.querySelector("img")?.getAttribute("src")).toBe("/admin/_files/products/12/gallery?index=0");
    expect(secondBtn.querySelector("img")?.getAttribute("src")).toBe("/admin/_files/products/12/gallery?index=1");
    expect(thirdBtn.querySelector("img")?.getAttribute("src")).toBe("/admin/_files/products/12/gallery?index=2");

    await user.click(secondBtn);
    const dialog = await screen.findByRole("dialog", { name: "Thư viện ảnh" });
    expect(within(dialog).getByText("Ảnh 2 / 3")).toBeTruthy();
    expect(within(dialog).getByRole("img", { name: "Thư viện ảnh" }).getAttribute("src")).toBe(
      "/admin/_files/products/12/gallery?index=1",
    );

    await user.click(within(dialog).getByRole("button", { name: "Ảnh sau" }));
    expect(within(dialog).getByText("Ảnh 3 / 3")).toBeTruthy();
    expect(within(dialog).getByRole("img", { name: "Thư viện ảnh" }).getAttribute("src")).toBe(
      "/admin/_files/products/12/gallery?index=2",
    );
    expect((within(dialog).getByRole("button", { name: "Ảnh sau" }) as HTMLButtonElement).disabled).toBe(true);

    await user.click(within(dialog).getByRole("button", { name: "Ảnh trước" }));
    expect(within(dialog).getByText("Ảnh 2 / 3")).toBeTruthy();
  });

  it("supports a JSON-encoded array string when multiple is true", () => {
    renderEntry(multiEntry, '["products/g/a.webp","products/g/b.webp"]');
    expect(screen.getByRole("button", { name: "Xem ảnh lớn: Thư viện ảnh (1/2)" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Xem ảnh lớn: Thư viện ảnh (2/2)" })).toBeTruthy();
  });

  it("renders EmptyValue dash for null, empty string, or empty array", () => {
    const emptySingle = renderEntry(singleEntry, null);
    expect(screen.getByText("—")).toBeTruthy();
    emptySingle.unmount();

    const emptyStr = renderEntry(singleEntry, "");
    expect(screen.getByText("—")).toBeTruthy();
    emptyStr.unmount();

    const emptyMulti = renderEntry(multiEntry, []);
    expect(screen.getByText("—")).toBeTruthy();
    emptyMulti.unmount();
  });
});
