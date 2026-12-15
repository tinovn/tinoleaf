"use client";
// The products list Tinoleaf draws, as a static preview: tino-ui's DataTable over fixed sample rows.
import { DataTable, IconTile, StatusBadge, type Column } from "@tino/ui";
import { siteText } from "../content/site-text";
import { money, PRODUCTS, STOCK_TONE, stockStatus, type Product } from "../content/sample-data";
import { useLang } from "../i18n";

const STOCK = {
  in: ["Còn hàng", "In stock"],
  low: ["Sắp hết", "Running low"],
  out: ["Hết hàng", "Sold out"],
  hidden: ["Đang ẩn", "Hidden"],
} as const;

export function ProductsPreview() {
  const lang = useLang();
  const en = lang === "en";
  const columns: Column<Product>[] = [
    {
      key: "name",
      header: en ? "Product" : "Sản phẩm",
      grow: true,
      cell: (r) => (
        <span className="flex min-w-0 items-center gap-3">
          <IconTile icon="cube" hue={r.hue} size={32} />
          <span className="min-w-0">
            <span className="block truncate font-semibold text-ink">{r.name}</span>
            <span className="block truncate text-[13px] text-ink-3">{r.category}</span>
          </span>
        </span>
      ),
    },
    { key: "price", header: en ? "Price" : "Giá", numeric: true, cell: (r) => money(r.price, lang) },
    {
      key: "stock",
      header: en ? "Stock" : "Tồn kho",
      numeric: true,
      hideBelow: "wide",
      cell: (r) => (en ? `${r.stock}` : `${r.stock} cái`),
    },
    {
      key: "status",
      header: en ? "Status" : "Trạng thái",
      hideBelow: "md",
      cell: (r) => <StatusBadge tone={STOCK_TONE[stockStatus(r)]}>{STOCK[stockStatus(r)][en ? 1 : 0]}</StatusBadge>,
    },
  ];
  const title = siteText(lang).previewTitle;
  return (
    <DataTable
      caption={title}
      title={title}
      columns={columns}
      rows={PRODUCTS}
      rowKey={(r) => r.id}
      pageSizes={[4]}
      defaultState={{ pageSize: 4 }}
    />
  );
}
