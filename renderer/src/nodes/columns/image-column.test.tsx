// Tests for ImageColumn: thumbnail loaded from row.media, empty fallback icon, rounded="full" circle vs rounded-lg,
// external-URL rejection for CSP 'self', and tableColumns registration with schema v1.5 media fixtures.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fireEvent, render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { vi as viText } from "../../i18n/vi";
import type { ImageColumn as ImageColumnNode, MoneyColumn, Page, Row, Rows } from "../../schema";
import { tableColumns, type CellContext } from "./index";
import { ImageColumn } from "./image-column";

const fixturesDir = resolve(process.cwd(), "../schema/v1/fixtures");
const loadFixture = <T,>(name: string): T => JSON.parse(readFileSync(`${fixturesDir}/${name}.json`, "utf8")) as T;

const ctx: CellContext = { locale: "vi", timezone: "Asia/Ho_Chi_Minh", text: viText };
const col: ImageColumnNode = { type: "image", name: "image_path", label: "Ảnh", rounded: "md" };

const rowWithImage: Row = {
  _key: "1",
  _can: { update: true, delete: false },
  media: { image_path: "/admin/_files/products/1/image_path" },
  image_path: "products/covers/0193c8f29a.webp",
};

const rowWithoutImage: Row = {
  _key: "2",
  _can: { update: true, delete: true },
  image_path: null,
};

describe("ImageColumn", () => {
  it("renders a lazy same-origin img from row.media with rounded-lg frame", () => {
    const { container } = render(<ImageColumn column={col} value={rowWithImage.image_path as string} row={rowWithImage} ctx={ctx} />);
    const frame = container.firstElementChild as HTMLElement;
    expect(frame.className).toContain("size-9");
    expect(frame.className).toContain("rounded-lg");
    const img = container.querySelector("img") as HTMLImageElement;
    expect(img).toBeTruthy();
    expect(img.getAttribute("src")).toBe("/admin/_files/products/1/image_path");
    expect(img.getAttribute("loading")).toBe("lazy");
    expect(img.getAttribute("alt")).toBe("");
  });

  it("renders a circular frame when rounded is full", () => {
    const { container } = render(
      <ImageColumn column={{ ...col, rounded: "full" }} value={rowWithImage.image_path as string} row={rowWithImage} ctx={ctx} />,
    );
    const frame = container.firstElementChild as HTMLElement;
    expect(frame.className).toContain("rounded-full");
  });

  it("renders fallback icon without img when row.media lacks the column or image fails to load", () => {
    const empty = render(<ImageColumn column={col} value={null} row={rowWithoutImage} ctx={ctx} />);
    expect(empty.container.querySelector("img")).toBeNull();
    expect(empty.container.querySelector("svg")).toBeTruthy();
    empty.unmount();

    const broken = render(<ImageColumn column={col} value="x.webp" row={rowWithImage} ctx={ctx} />);
    const img = broken.container.querySelector("img")!;
    fireEvent.error(img);
    expect(broken.container.querySelector("img")).toBeNull();
    expect(broken.container.querySelector("svg")).toBeTruthy();
  });

  it("refuses external URLs to keep CSP img-src 'self'", () => {
    const externalRow: Row = {
      _key: "3",
      _can: { update: true, delete: true },
      media: { image_path: "https://cdn.example/evil.png" },
      image_path: "evil.png",
    };
    const { container } = render(<ImageColumn column={col} value="evil.png" row={externalRow} ctx={ctx} />);
    expect(container.querySelector("img")).toBeNull();
    expect(container.querySelector("svg")).toBeTruthy();
  });

  it("puts a first image column beside the name column as its thumbnail (fixture rows.shop-products-media)", () => {
    const page = loadFixture<Page>("page.shop-products-images");
    const rows = loadFixture<Rows>("rows.shop-products-media");
    const { columns, unknown } = tableColumns(page.table!.columns, ctx);
    expect(unknown).toEqual([]);
    // The name stays the first cell, also on a phone's cards; the image is its lead.
    expect(columns.map((c) => c.key)).toEqual(["name", "price", "stock"]);
    const nameCol = columns[0]!;

    const first = render(<>{nameCol.lead!(rows.data[0]!)}</>);
    expect(first.container.querySelector("img")?.getAttribute("src")).toBe("/admin/_files/products/1/image_path");
    first.unmount();

    const second = render(<>{nameCol.lead!(rows.data[1]!)}</>);
    expect(second.container.querySelector("img")).toBeNull();
    expect(second.container.querySelector("svg")).toBeTruthy();
  });

  it("keeps an image column of its own when it is not followed by a text column", () => {
    const money: MoneyColumn = { type: "money", name: "price", label: "Giá", currency: "VND" };
    const { columns } = tableColumns([col, money], ctx);
    expect(columns.map((c) => c.key)).toEqual(["image_path", "price"]);
    expect(columns[1]!.lead).toBeUndefined();
  });
});
