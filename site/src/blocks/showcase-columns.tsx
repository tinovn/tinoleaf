"use client";
// Live interactive showcases for all 6 Table Columns (`renderer/src/nodes/columns`) and 2 Table Filters (`FilterBar`),
// driven by `schema/v1/fixtures/rows.shop-products.json` and `options.shop-categories.json`.
import { DataTable, FilterBar, type FilterBarActiveItem } from "@tino/ui";
import { useMemo, useState } from "react";
import { en as rendererEn } from "../../../renderer/src/i18n/en";
import { vi as rendererVi } from "../../../renderer/src/i18n/vi";
import { tableColumns } from "../../../renderer/src/nodes/columns";
import type { Column, Row } from "../../../renderer/src/schema";
import categoriesFixture from "../../../schema/v1/fixtures/options.shop-categories.json";
import rowsFixture from "../../../schema/v1/fixtures/rows.shop-products.json";
import { useSiteEnv } from "../env";
import type { DocShowcaseKind } from "../lib/docs-types";
import { foldVietnamese } from "../lib/vietnamese-fold";
import { ShowcaseFrame } from "./showcase-frame";

const ENRICHED_ROWS: Row[] = rowsFixture.data.map((row, idx) => ({
  ...row,
  media:
    idx === 0
      ? { image_path: "/images/panel-products.webp", avatar: "/images/panel-form.webp" }
      : idx === 2
        ? { image_path: "/images/panel-form.webp", avatar: "/images/panel-dashboard.webp" }
        : undefined,
  image_path: idx === 0 ? "products/covers/0193c8f29a.webp" : idx === 2 ? "products/covers/0193c8f29b.webp" : null,
  avatar: idx === 0 ? "customers/avatars/lan.webp" : idx === 2 ? "customers/avatars/tu.webp" : null,
  weight: idx === 0 ? 1.25 : idx === 1 ? 0.12 : 0.45,
  usd_price: idx === 0 ? 1599 : idx === 1 ? 199 : 399,
  status: idx === 0 ? "paid" : idx === 1 ? "ship" : "new",
  available_on: idx === 0 ? "2026-12-14" : idx === 1 ? "2026-12-15" : "2026-12-20",
  placed_at: idx === 0 ? "2026-12-14T09:12:00+07:00" : idx === 1 ? "2026-12-14T14:05:00+07:00" : "2026-12-15T08:30:00+07:00",
}));

export function ColumnAndFilterShowcase({ kind }: { kind: DocShowcaseKind }) {
  const { lang } = useSiteEnv();
  const en = lang === "en";
  const text = en ? rendererEn : rendererVi;
  const cellCtx = useMemo(() => ({ locale: lang, timezone: "Asia/Ho_Chi_Minh", text }), [lang, text]);

  const [statusChip, setStatusChip] = useState("");
  const [catFilter, setCatFilter] = useState("");
  const [ternaryVal, setTernaryVal] = useState("");
  const [searchQ, setSearchQ] = useState("");

  const schemaCols = useMemo((): Column[] => {
    switch (kind) {
      case "column-text":
        return [
          { type: "text", name: "name", label: en ? "Product" : "Sản phẩm", description: "category.name", sortable: true, searchable: true },
          { type: "text", name: "sku", label: "SKU", mono: true, copyable: true, sortable: true },
          { type: "text", name: "category.name", label: en ? "Category" : "Danh mục", hide_below: "md" },
        ];
      case "column-number":
        return [
          { type: "text", name: "name", label: en ? "Product" : "Sản phẩm" },
          { type: "number", name: "stock", label: en ? "Stock" : "Tồn kho", suffix: en ? "pcs" : "cái", sortable: true },
          { type: "number", name: "weight", label: en ? "Weight" : "Khối lượng", decimals: 2, suffix: "kg", sortable: true },
        ];
      case "column-money":
        return [
          { type: "text", name: "name", label: en ? "Product" : "Sản phẩm" },
          { type: "money", name: "price", label: en ? "Price (VND)" : "Giá (VND)", currency: "VND", sortable: true },
          { type: "money", name: "usd_price", label: en ? "Export (USD)" : "Xuất khẩu (USD)", currency: "USD", decimals: 2, sortable: true },
        ];
      case "column-badge":
        return [
          { type: "text", name: "name", label: en ? "Order item" : "Mặt hàng" },
          {
            type: "badge",
            name: "status",
            label: en ? "Status" : "Trạng thái",
            sortable: true,
            options: [
              { value: "new", label: en ? "Pending" : "Chờ xử lý", color: "warning" },
              { value: "ship", label: en ? "Shipping" : "Đang giao", color: "info" },
              { value: "paid", label: en ? "Paid" : "Đã thanh toán", color: "success" },
              { value: "cancel", label: en ? "Cancelled" : "Đã huỷ", color: "danger" },
            ],
          },
        ];
      case "column-toggle":
        return [
          { type: "text", name: "name", label: en ? "Product" : "Sản phẩm" },
          { type: "money", name: "price", label: en ? "Price" : "Giá", currency: "VND" },
          { type: "toggle", name: "visible", label: en ? "Visible" : "Hiện" },
        ];
      case "column-date":
        return [
          { type: "text", name: "name", label: en ? "Product" : "Sản phẩm" },
          { type: "date", name: "available_on", label: en ? "Date" : "Ngày mở bán", format: "date", sortable: true },
          { type: "date", name: "placed_at", label: en ? "Timestamp (+07:00)" : "Thời điểm (+07:00)", format: "datetime", sortable: true },
        ];
      case "column-image":
        return [
          { type: "image", name: "image_path", label: en ? "Image" : "Ảnh", rounded: "md" },
          { type: "image", name: "avatar", label: en ? "Circular" : "Tròn", rounded: "full" },
          { type: "text", name: "name", label: en ? "Product" : "Sản phẩm", description: "sku" },
          { type: "money", name: "price", label: en ? "Price" : "Giá", currency: "VND" },
        ];
      default:
        return [
          { type: "text", name: "name", label: en ? "Product" : "Sản phẩm", description: "sku" },
          { type: "text", name: "category.name", label: en ? "Category" : "Danh mục" },
          { type: "money", name: "price", label: en ? "Price" : "Giá", currency: "VND" },
          {
            type: "badge",
            name: "status",
            label: en ? "Status" : "Trạng thái",
            options: [
              { value: "new", label: en ? "Pending" : "Chờ xử lý", color: "warning" },
              { value: "ship", label: en ? "Shipping" : "Đang giao", color: "info" },
              { value: "paid", label: en ? "Paid" : "Đã thanh toán", color: "success" },
            ],
          },
          { type: "toggle", name: "visible", label: en ? "Visible" : "Hiện" },
        ];
    }
  }, [kind, en]);

  const { columns } = useMemo(() => tableColumns(schemaCols, cellCtx), [schemaCols, cellCtx]);

  if (kind === "filter-select") {
    const statusLabels: Record<string, string> = {
      paid: en ? "Paid" : "Đã thanh toán",
      ship: en ? "Shipping" : "Đang giao",
      new: en ? "Pending" : "Chờ xử lý",
    };
    const catMap: Record<string, string> = { "3": "Bánh kem", "4": "Bánh ngọt" };
    const filtered = ENRICHED_ROWS.filter((r) => {
      if (statusChip && r.status !== statusChip) return false;
      if (catFilter && r["category.name"] !== catMap[catFilter]) return false;
      return true;
    });
    const active: FilterBarActiveItem[] = [];
    if (statusChip) active.push({ key: "status", label: `${en ? "Status" : "Trạng thái"}: ${statusLabels[statusChip]}`, onRemove: () => setStatusChip("") });
    if (catFilter) active.push({ key: "cat", label: `${en ? "Category" : "Danh mục"}: ${catMap[catFilter]}`, onRemove: () => setCatFilter("") });

    return (
      <ShowcaseFrame valuePreview={{ "filter[status]": statusChip || undefined, "filter[category_id]": catFilter || undefined }}>
        <div className="space-y-3">
          <FilterBar
            label={en ? "Product filters" : "Bộ lọc sản phẩm"}
            chips={{
              label: en ? "Status" : "Trạng thái",
              value: statusChip,
              onChange: setStatusChip,
              options: [
                ["", text.filterAll],
                ["paid", statusLabels.paid!],
                ["ship", statusLabels.ship!],
                ["new", statusLabels.new!],
              ],
            }}
            selects={[
              {
                key: "category_id",
                label: en ? "Category" : "Danh mục",
                value: catFilter,
                onChange: setCatFilter,
                options: [{ value: "", label: text.filterAllOf(en ? "Category" : "Danh mục") }, ...categoriesFixture.data],
              },
            ]}
            active={{ items: active, onClear: () => { setStatusChip(""); setCatFilter(""); } }}
          />
          <DataTable caption={en ? "Products" : "Sản phẩm"} mode="client" mobile="cards" columns={columns} rows={filtered} rowKey={(r) => r._key} pageSizes={[10]} defaultState={{ pageSize: 10 }} filtered={Boolean(statusChip || catFilter)} />
        </div>
      </ShowcaseFrame>
    );
  }

  if (kind === "filter-ternary") {
    const foldedQ = foldVietnamese(searchQ.trim());
    const filtered = ENRICHED_ROWS.filter((r) => {
      if (ternaryVal === "true" && r.visible !== true) return false;
      if (ternaryVal === "false" && r.visible !== false) return false;
      if (foldedQ && !foldVietnamese(`${String(r.name)} ${String(r.sku)}`).includes(foldedQ)) return false;
      return true;
    });
    const trueLbl = en ? "Visible" : "Đang hiện";
    const falseLbl = en ? "Hidden" : "Đang ẩn";
    const active: FilterBarActiveItem[] = [];
    if (searchQ.trim()) active.push({ key: "q", label: `${text.filterKeyword}: ${searchQ.trim()}`, onRemove: () => setSearchQ("") });
    if (ternaryVal) active.push({ key: "visible", label: `${en ? "Storefront" : "Trên cửa hàng"}: ${ternaryVal === "true" ? trueLbl : falseLbl}`, onRemove: () => setTernaryVal("") });

    return (
      <ShowcaseFrame valuePreview={{ q: searchQ.trim() || undefined, "filter[is_visible]": ternaryVal || undefined }}>
        <div className="space-y-3">
          <FilterBar
            label={en ? "Visibility filter" : "Lọc hiển thị"}
            search={{ value: searchQ, onChange: setSearchQ, placeholder: en ? "Search name or SKU (accent-insensitive)..." : "Tìm tên bánh hoặc SKU (không dấu)..." }}
            selects={[
              {
                key: "is_visible",
                label: en ? "Storefront" : "Trên cửa hàng",
                value: ternaryVal,
                onChange: setTernaryVal,
                options: [
                  { value: "", label: text.filterAllOf(en ? "Storefront" : "Trên cửa hàng") },
                  { value: "true", label: trueLbl },
                  { value: "false", label: falseLbl },
                ],
              },
            ]}
            active={{ items: active, onClear: () => { setSearchQ(""); setTernaryVal(""); } }}
          />
          <DataTable caption={en ? "Products" : "Sản phẩm"} mode="client" mobile="cards" columns={columns} rows={filtered} rowKey={(r) => r._key} pageSizes={[10]} defaultState={{ pageSize: 10 }} filtered={Boolean(searchQ.trim() || ternaryVal)} />
        </div>
      </ShowcaseFrame>
    );
  }

  return (
    <ShowcaseFrame>
      <DataTable
        caption={en ? "Sample records" : "Dữ liệu mẫu"}
        mode="client"
        mobile="cards"
        columns={columns}
        rows={ENRICHED_ROWS}
        rowKey={(r) => r._key}
        pageSizes={[10]}
        defaultState={{ pageSize: 10 }}
      />
    </ShowcaseFrame>
  );
}
