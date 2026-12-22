"use client";
// Visual Component Library gallery (`:::gallery`):
// renders a responsive card grid where each card draws a real non-image UI miniature of the component
// (zero nested <button>/<input> elements inside <Link> for strict HTML5/ARIA compliance) and opens its showcase page.
import { cx, fieldBox, FOCUS_RING, IconTile, StatusBadge, useTinoLink } from "@tino/ui";
import { Calendar, Check, ChevronDown, Clock, Copy, Download, GripVertical, Image, Lock, Pencil, RotateCcw, Search, Trash2, Upload } from "lucide-react";
import {
  COMPONENT_GROUP_LABELS,
  componentDisplayName,
  getGalleryGroups,
} from "../content/component-catalog";
import { useSiteEnv } from "../env";
import type { DocEdition, DocGalleryScope, DocShowcaseKind } from "../lib/docs-types";

function MiniPreview({ kind, en }: { kind: DocShowcaseKind; en: boolean }) {
  const box = cx(fieldBox(), "flex h-9 items-center justify-between px-3 text-[12.5px]");
  switch (kind) {
    case "field-text":
      return (
        <div className="space-y-1">
          <span className="block text-[11.5px] font-semibold text-ink">{en ? "Product name" : "Tên sản phẩm"}</span>
          <div className={box}>
            <span className="truncate text-ink">Bánh kem dâu 20 cm</span>
            <span className="font-mono text-[11px] text-ink-3">160</span>
          </div>
        </div>
      );
    case "field-textarea":
      return (
        <div className="space-y-1">
          <span className="block text-[11.5px] font-semibold text-ink">{en ? "Description" : "Mô tả"}</span>
          <div className={cx(fieldBox(), "p-2.5 text-[12px] leading-snug text-ink-2")}>
            <span className="line-clamp-2 block">{en ? "Fresh strawberry sponge cake..." : "Bánh bông lan kem tươi dâu Đà Lạt..."}</span>
            <span className="mt-1 block text-right font-mono text-[10.5px] text-ink-3">34 / 500</span>
          </div>
        </div>
      );
    case "field-select":
      return (
        <div className="space-y-1">
          <span className="block text-[11.5px] font-semibold text-ink">{en ? "Category" : "Danh mục"}</span>
          <div className={box}>
            <span className="text-ink">Bánh kem</span>
            <ChevronDown className="size-3.5 text-ink-3" />
          </div>
        </div>
      );
    case "field-toggle":
      return (
        <div className="flex items-center justify-between rounded-xl border border-line bg-panel px-3 py-2.5">
          <span className="text-[12.5px] font-semibold text-ink">{en ? "Visible in shop" : "Hiện trên cửa hàng"}</span>
          <span className="inline-flex h-5 w-9 items-center rounded-full bg-brand-fill p-0.5">
            <span className="ml-auto size-4 rounded-full bg-on-brand" />
          </span>
        </div>
      );
    case "field-number":
      return (
        <div className="space-y-1">
          <span className="block text-[11.5px] font-semibold text-ink">{en ? "Stock" : "Tồn kho"}</span>
          <div className={box}>
            <span className="font-medium text-ink tabular-nums">32</span>
            <span className="text-[11.5px] text-ink-3">{en ? "pcs" : "cái"}</span>
          </div>
        </div>
      );
    case "field-money":
      return (
        <div className="space-y-1">
          <span className="block text-[11.5px] font-semibold text-ink">{en ? "Price" : "Giá bán"}</span>
          <div className={box}>
            <span className="font-medium text-ink tabular-nums">{en ? "390,000" : "390.000"}</span>
            <span className="font-semibold text-brand-ink">{en ? "₫" : "đ"}</span>
          </div>
        </div>
      );
    case "field-date":
      return (
        <div className="space-y-1">
          <span className="block text-[11.5px] font-semibold text-ink">{en ? "Available on" : "Ngày mở bán"}</span>
          <div className={box}>
            <span className="text-ink tabular-nums">2026-12-15</span>
            <Calendar className="size-3.5 text-ink-3" />
          </div>
        </div>
      );
    case "field-datetime":
      return (
        <div className="space-y-1">
          <span className="block text-[11.5px] font-semibold text-ink">{en ? "Placed at (+07:00)" : "Thời điểm (+07:00)"}</span>
          <div className={box}>
            <span className="truncate text-ink tabular-nums">15/12/2026 09:30</span>
            <Clock className="size-3.5 shrink-0 text-ink-3" />
          </div>
        </div>
      );
    case "field-multi-select":
      return (
        <div className="space-y-1">
          <span className="block text-[11.5px] font-semibold text-ink">{en ? "Allergens" : "Chất gây dị ứng"}</span>
          <div className={cx(fieldBox(), "flex min-h-9 items-center justify-between gap-1.5 px-2.5 py-1")}>
            <span className="flex flex-wrap items-center gap-1">
              <span className="rounded-full bg-panel-3 px-2 py-0.5 text-[11px] font-medium text-ink">{en ? "Milk" : "Sữa"}</span>
              <span className="rounded-full bg-panel-3 px-2 py-0.5 text-[11px] font-medium text-ink">{en ? "Egg" : "Trứng"}</span>
            </span>
            <ChevronDown className="size-3.5 shrink-0 text-ink-3" />
          </div>
        </div>
      );
    case "field-checkbox-list":
      return (
        <div className="grid grid-cols-2 gap-2 rounded-lg border border-line bg-panel px-2.5 py-2 text-[11.5px]">
          <span className="inline-flex items-center gap-1.5 font-medium text-ink">
            <span className="grid size-3.5 shrink-0 place-items-center rounded-[3px] bg-brand-fill text-on-brand">
              <Check className="size-2.5" strokeWidth={3} />
            </span>
            <span className="truncate">{en ? "Storefront" : "Website"}</span>
          </span>
          <span className="inline-flex items-center gap-1.5 font-medium text-ink">
            <span className="grid size-3.5 shrink-0 place-items-center rounded-[3px] bg-brand-fill text-on-brand">
              <Check className="size-2.5" strokeWidth={3} />
            </span>
            <span className="truncate">{en ? "Counter" : "Quầy tiệm"}</span>
          </span>
          <span className="inline-flex items-center gap-1.5 text-ink-2">
            <span className="size-3.5 shrink-0 rounded-[3px] bg-panel ring-1 ring-line-2 ring-inset" />
            <span className="truncate">{en ? "Delivery" : "Giao nhanh"}</span>
          </span>
        </div>
      );
    case "field-radio":
      return (
        <div className="grid grid-cols-2 gap-1.5">
          <div className="rounded-lg bg-brand-50 px-2.5 py-2 ring-[1.5px] ring-brand-ink ring-inset">
            <span className="flex items-center gap-1.5 text-[11.5px] font-semibold text-ink">
              <span className="size-3 shrink-0 rounded-full ring-4 ring-brand-ink ring-inset" />
              {en ? "VIP" : "Thân thiết"}
            </span>
          </div>
          <div className="rounded-lg bg-panel px-2.5 py-2 ring-1 ring-line-strong ring-inset">
            <span className="flex items-center gap-1.5 text-[11.5px] font-medium text-ink-2">
              <span className="size-3 shrink-0 rounded-full ring-1 ring-line-strong ring-inset" />
              {en ? "Regular" : "Thường"}
            </span>
          </div>
        </div>
      );
    case "field-tags":
      return (
        <div className="space-y-1.5">
          <div className={cx(fieldBox(), "flex min-h-8 flex-wrap items-center gap-1 px-2 py-1")}>
            <span className="rounded-full bg-panel-3 px-2 py-0.5 text-[11px] font-medium text-ink">{en ? "Message" : "Ghi chữ"}</span>
            <span className="rounded-full bg-panel-3 px-2 py-0.5 text-[11px] font-medium text-ink">{en ? "Candles" : "Nến"}</span>
          </div>
          <div className="flex flex-wrap gap-1">
            <span className="rounded-full bg-selected px-2 py-0.5 text-[10.5px] font-semibold text-on-selected">{en ? "Message" : "Ghi chữ"}</span>
            <span className="rounded-full bg-panel px-2 py-0.5 text-[10.5px] text-ink-2 ring-1 ring-line ring-inset">{en ? "Gift box" : "Hộp quà"}</span>
          </div>
        </div>
      );
    case "field-file-upload":
      return (
        <div className="flex items-center justify-between gap-2 rounded-xl border border-dashed border-line-2 bg-panel-2 px-3 py-2.5 text-[11.5px]">
          <span className="inline-flex min-w-0 items-center gap-2">
            <span className="grid size-7 shrink-0 place-items-center rounded-lg bg-panel text-ink-3 shadow-ctl">
              <Upload className="size-3.5" strokeWidth={2} />
            </span>
            <span className="truncate font-medium text-ink">{en ? "Drop image · 2 MB" : "Kéo thả ảnh · 2 MB"}</span>
          </span>
          <span className="shrink-0 rounded-ctl bg-panel px-2.5 py-1 text-[11px] font-semibold text-ink shadow-ctl">
            {en ? "Choose image" : "Chọn ảnh"}
          </span>
        </div>
      );
    case "field-repeater":
      return (
        <div className="space-y-1.5">
          <div className="flex items-center justify-between gap-2 rounded-lg border border-line bg-panel px-2.5 py-1.5 text-[11.5px]">
            <span className="inline-flex min-w-0 items-center gap-1.5 font-semibold text-ink">
              <GripVertical className="size-3.5 shrink-0 text-ink-3" strokeWidth={2} />
              <span className="truncate">{en ? "Size" : "Kích cỡ"}</span>
            </span>
            <StatusBadge tone="off" dot={false}>
              <Lock className="size-2.5" strokeWidth={2} />
              {en ? "Locked" : "Đã khoá"}
            </StatusBadge>
          </div>
          <div className="flex items-center justify-between gap-2 rounded-lg border border-line bg-panel px-2.5 py-1.5 text-[11.5px]">
            <span className="inline-flex min-w-0 items-center gap-1.5 font-medium text-ink-2">
              <GripVertical className="size-3.5 shrink-0 text-ink-3" strokeWidth={2} />
              <span className="truncate">{en ? "Frosting color" : "Màu kem phủ"}</span>
            </span>
            <span className="text-[10.5px] text-ink-3">2 {en ? "levels" : "tầng"}</span>
          </div>
        </div>
      );
    case "layout-section":
      return (
        <div className="grid grid-cols-[1.4fr_1fr] gap-2">
          <div className="rounded-lg border border-line bg-panel p-2">
            <span className="block text-[11px] font-semibold text-ink">{en ? "Details" : "Thông tin"}</span>
            <span className="mt-1.5 block h-2.5 w-4/5 rounded-xs bg-panel-3" />
            <span className="mt-1 block h-2.5 w-3/5 rounded-xs bg-panel-3" />
          </div>
          <div className="rounded-lg border border-line bg-panel p-2">
            <span className="block text-[11px] font-semibold text-brand-ink">aside</span>
            <span className="mt-1.5 block h-2.5 w-full rounded-xs bg-panel-3" />
          </div>
        </div>
      );
    case "layout-tabs":
      return (
        <div className="space-y-2">
          <div className="flex items-center gap-2 border-b border-line pb-1.5 text-[11px]">
            <span className="inline-flex items-center gap-1 border-b-2 border-brand-fill pb-1 font-semibold text-ink">
              {en ? "Details" : "Thông tin"}
              <span className="rounded-full bg-bad-bg px-1.5 py-0.5 text-[10px] leading-none font-semibold text-bad tabular-nums">
                {en ? "1 error" : "1 lỗi"}
              </span>
            </span>
            <span className="pb-1 font-medium text-ink-3">{en ? "Options" : "Tuỳ chọn"}</span>
          </div>
          <div className="rounded-lg border border-line bg-panel p-2">
            <span className="block h-2.5 w-3/4 rounded-xs bg-panel-3" />
          </div>
        </div>
      );
    case "layout-fieldset":
      return (
        <div className="rounded-lg border border-line bg-panel p-2">
          <div className="rounded-md border border-line bg-panel-2/60 p-2">
            <span className="block text-[10.5px] font-semibold text-ink-2">{en ? "Pricing & stock" : "Giá & Tồn kho"}</span>
            <div className="mt-1.5 grid grid-cols-3 gap-1.5">
              <span className="block h-3 rounded-xs bg-panel-3" />
              <span className="block h-3 rounded-xs bg-panel-3" />
              <span className="block h-3 rounded-xs bg-panel-3" />
            </div>
          </div>
        </div>
      );
    case "column-text":
      return (
        <div className="flex items-center justify-between rounded-lg border border-line bg-panel px-3 py-2">
          <div className="min-w-0">
            <span className="block truncate text-[12.5px] font-medium text-ink">Bánh kem dâu</span>
            <span className="block text-[11px] text-ink-3">Bánh kem</span>
          </div>
          <span className="inline-flex items-center gap-1 font-mono text-[11.5px] text-ink-2">
            BK-0142 <Copy className="size-3 text-ink-3" />
          </span>
        </div>
      );
    case "column-number":
      return (
        <div className="flex items-center justify-between rounded-lg border border-line bg-panel px-3 py-2 text-[12.5px]">
          <span className="text-ink-3">{en ? "Stock" : "Tồn kho"}</span>
          <span className="font-semibold text-ink tabular-nums">{en ? "1,204 pcs" : "1.204 cái"}</span>
        </div>
      );
    case "column-money":
      return (
        <div className="flex items-center justify-between rounded-lg border border-line bg-panel px-3 py-2 text-[12.5px]">
          <span className="text-ink-3">VND</span>
          <span className="font-semibold text-ink tabular-nums">{en ? "₫390,000" : "390.000 đ"}</span>
        </div>
      );
    case "column-badge":
      return (
        <div className="flex flex-wrap items-center gap-1.5 rounded-lg border border-line bg-panel px-3 py-2">
          <StatusBadge tone="ok">{en ? "Paid" : "Đã thanh toán"}</StatusBadge>
          <StatusBadge tone="warn">{en ? "Pending" : "Chờ xử lý"}</StatusBadge>
        </div>
      );
    case "column-toggle":
      return (
        <div className="flex items-center justify-between rounded-lg border border-line bg-panel px-3 py-2">
          <span className="text-[12px] text-ink-3">{en ? "Visible" : "Hiện"}</span>
          <span className="inline-flex h-5 w-9 items-center rounded-full bg-brand-fill/75 p-0.5">
            <span className="ml-auto size-4 rounded-full bg-on-brand" />
          </span>
        </div>
      );
    case "column-date":
      return (
        <div className="flex items-center justify-between rounded-lg border border-line bg-panel px-3 py-2 text-[12px] tabular-nums">
          <span className="text-ink">14/12/2026</span>
          <span className="text-ink-3">09:12</span>
        </div>
      );
    case "column-image":
      return (
        <div className="flex items-center justify-between gap-2 rounded-lg border border-line bg-panel px-3 py-2">
          <div className="flex items-center gap-2">
            <span className="inline-grid size-8 shrink-0 place-items-center overflow-hidden rounded-lg bg-panel-2 ring-1 ring-line">
              <img src="/images/panel-products.webp" alt="" loading="lazy" className="size-full object-cover" />
            </span>
            <span className="inline-grid size-8 shrink-0 place-items-center rounded-full bg-panel-2 text-ink-3 ring-1 ring-line">
              <Image className="size-3.5" strokeWidth={2} />
            </span>
          </div>
          <span className="font-mono text-[11px] text-ink-3">Row.media</span>
        </div>
      );
    case "table-reorderable":
      return (
        <div className="space-y-1.5">
          <div className="flex items-center gap-2 rounded-lg border border-line bg-panel px-2.5 py-1.5 text-[11.5px]">
            <GripVertical className="size-3.5 shrink-0 text-ink-3" strokeWidth={2} />
            <span className="truncate font-semibold text-ink">{en ? "Cakes" : "Bánh kem"}</span>
            <span className="ml-auto font-mono text-[10.5px] text-ink-3">banh-kem</span>
          </div>
          <div className="flex items-center gap-2 rounded-lg border border-line bg-panel px-2.5 py-1.5 text-[11.5px]">
            <GripVertical className="size-3.5 shrink-0 text-ink-3" strokeWidth={2} />
            <span className="truncate font-medium text-ink-2">{en ? "Breads" : "Bánh mì"}</span>
            <span className="ml-auto font-mono text-[10.5px] text-ink-3">banh-mi</span>
          </div>
        </div>
      );
    case "table-inline-edit":
      return (
        <div className="space-y-1.5">
          <div className="flex items-center justify-between gap-2 rounded-lg border border-line bg-panel px-3 py-1.5 text-[12px]">
            <span className="truncate font-medium text-ink">Bánh kem dâu</span>
            <span className="inline-flex shrink-0 items-center gap-1 rounded-md border border-dashed border-brand-ink bg-brand-50/60 px-2 py-0.5 font-semibold text-ink tabular-nums">
              <Pencil className="size-3 text-brand-ink" strokeWidth={2} />
              {en ? "₫390,000" : "390.000 đ"}
            </span>
          </div>
          <div className="flex items-center justify-end gap-1.5 text-[10.5px]">
            <span className="rounded-md border border-line bg-panel px-2 py-0.5 font-medium text-ink-2">
              {en ? "Cancel" : "Huỷ"}
            </span>
            <span className="rounded-md bg-brand-fill px-2 py-0.5 font-semibold text-on-brand">
              {en ? "Save" : "Lưu"}
            </span>
          </div>
        </div>
      );
    case "table-summaries":
      return (
        <div className="space-y-1.5">
          <div className="flex items-center justify-between gap-2 rounded-lg border border-line bg-panel px-2.5 py-1.5 text-[11.5px]">
            <span className="font-mono font-medium text-ink">10482</span>
            <span className="font-semibold text-ink tabular-nums">{en ? "₫515,000" : "515.000 đ"}</span>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-1.5 rounded-lg border border-line bg-brand-50 px-2.5 py-1 text-[10.5px]">
            <span className="font-semibold text-brand-ink">{en ? "Selected 2 rows" : "Đã chọn 2 dòng"}</span>
            <span className="font-semibold text-ink tabular-nums">
              {en ? "Sum ₫905,000" : "Tổng 905.000 đ"}
            </span>
          </div>
        </div>
      );
    case "table-shortcuts":
      return (
        <div className="space-y-1.5">
          <div className="flex items-center gap-2 overflow-hidden border-b border-line px-1 pb-1.5 text-[11.5px]">
            <span className="inline-flex shrink-0 items-center gap-1 font-semibold text-ink">
              {en ? "Pending" : "Chờ xử lý"}
              <span className="rounded-full bg-brand-100 px-1.5 py-0.5 text-[10px] leading-none font-semibold text-brand-ink tabular-nums">
                19
              </span>
            </span>
            <span className="truncate font-medium text-ink-3">
              {en ? "Orders ≥ 500k" : "Đơn từ 500k"}
            </span>
          </div>
          <div className="flex items-center justify-end text-[10.5px] font-semibold text-brand-ink">
            {en ? "+ Save shortcut" : "+ Lưu lối tắt"}
          </div>
        </div>
      );
    case "filter-select":
      return (
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="rounded-full bg-brand-fill px-2.5 py-1 text-[11.5px] font-semibold text-on-brand">
            {en ? "All" : "Tất cả"}
          </span>
          <span className="rounded-full border border-line-2 bg-panel px-2.5 py-1 text-[11.5px] text-ink-2">
            Bánh kem
          </span>
          <span className="rounded-full border border-line-2 bg-panel px-2.5 py-1 text-[11.5px] text-ink-2">
            Bánh ngọt
          </span>
        </div>
      );
    case "filter-ternary":
      return (
        <div className="flex items-center justify-between rounded-full border border-line-2 bg-panel px-3 py-1.5 text-[12px]">
          <span className="inline-flex items-center gap-1.5 text-ink">
            <Search className="size-3.5 text-ink-3" />
            {en ? "Storefront: Visible" : "Trên cửa hàng: Đang hiện"}
          </span>
          <ChevronDown className="size-3.5 text-ink-3" />
        </div>
      );
    case "filter-date-range":
      return (
        <div className="flex items-center justify-between rounded-full border border-line-2 bg-panel px-3 py-1.5 text-[12px]">
          <span className="tabular-nums font-medium text-ink">
            {en ? "01 Dec – 22 Dec 2026" : "01/12/2026 – 22/12/2026"}
          </span>
          <Calendar className="size-3.5 shrink-0 text-ink-3" />
        </div>
      );
    case "filter-advanced":
      return (
        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-[11px] font-semibold text-ink-2">
            <span>{en ? "Orders matching all:" : "Đơn hàng khớp tất cả:"}</span>
            <span className="rounded-full bg-brand-fill px-1.5 py-0.5 text-[10px] text-on-brand">2</span>
          </div>
          <div className="flex flex-wrap gap-1">
            <span className="rounded-full bg-panel-3 px-2 py-0.5 text-[11px] font-medium text-ink-2">
              {en ? "Total ≥ ₫200,000" : "Tổng ≥ 200.000 đ"}
            </span>
            <span className="rounded-full bg-panel-3 px-2 py-0.5 text-[11px] font-medium text-ink-2">
              {en ? "Status is Pending" : "Trạng thái là Chờ xử lý"}
            </span>
          </div>
        </div>
      );
    case "entry-text":
      return (
        <div className="rounded-lg border border-line bg-panel px-3 py-2">
          <span className="block text-[11px] text-ink-3">{en ? "Order code" : "Mã đơn"}</span>
          <span className="mt-0.5 inline-flex items-center gap-1.5 font-mono text-[12.5px] font-semibold text-ink">
            10482 <Copy className="size-3 text-ink-3" />
          </span>
        </div>
      );
    case "entry-number":
      return (
        <div className="flex items-center justify-between rounded-lg border border-line bg-panel px-3 py-2 text-[12.5px]">
          <span className="text-ink-3">{en ? "Items" : "Số món"}</span>
          <span className="font-semibold text-ink tabular-nums">{en ? "3 items" : "3 món"}</span>
        </div>
      );
    case "entry-money":
      return (
        <div className="flex items-center justify-between rounded-lg border border-line bg-panel px-3 py-2 text-[12.5px]">
          <span className="text-ink-3">{en ? "Total" : "Tổng tiền"}</span>
          <span className="font-semibold text-ink tabular-nums">{en ? "₫450,000" : "450.000 đ"}</span>
        </div>
      );
    case "entry-badge":
      return (
        <div className="flex items-center justify-between rounded-lg border border-line bg-panel px-3 py-2 text-[12px]">
          <span className="text-ink-3">{en ? "Status" : "Trạng thái"}</span>
          <StatusBadge tone="warn">{en ? "Pending" : "Chờ xử lý"}</StatusBadge>
        </div>
      );
    case "entry-boolean":
      return (
        <div className="flex items-center justify-between rounded-lg border border-line bg-panel px-3 py-2 text-[12px]">
          <span className="text-ink-3">{en ? "Payment" : "Thanh toán"}</span>
          <StatusBadge tone="ok">{en ? "Paid" : "Đã thanh toán"}</StatusBadge>
        </div>
      );
    case "entry-date":
      return (
        <div className="flex items-center justify-between rounded-lg border border-line bg-panel px-3 py-2 text-[12px]">
          <span className="text-ink-3">{en ? "Placed at" : "Đặt lúc"}</span>
          <span className="font-semibold text-ink tabular-nums">14/12/2026 09:30</span>
        </div>
      );
    case "entry-image":
      return (
        <div className="flex items-center justify-between gap-2 rounded-lg border border-line bg-panel px-3 py-2">
          <span className="text-[12px] text-ink-3">{en ? "Product photo" : "Ảnh sản phẩm"}</span>
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block size-9 overflow-hidden rounded-lg bg-panel-2 ring-1 ring-line">
              <img src="/images/panel-products.webp" alt="" loading="lazy" className="size-full object-cover" />
            </span>
            <span className="inline-block size-9 overflow-hidden rounded-lg bg-panel-2 ring-1 ring-line">
              <img src="/images/panel-form.webp" alt="" loading="lazy" className="size-full object-cover" />
            </span>
          </span>
        </div>
      );
    case "action-edit":
      return (
        <div className="flex items-center justify-between rounded-lg border border-line bg-panel px-3 py-2 text-[12.5px]">
          <span className="truncate font-medium text-ink">Bánh kem dâu</span>
          <span className="inline-flex items-center gap-1 rounded-md bg-panel-2 px-2 py-1 text-[11.5px] font-semibold text-brand-ink">
            <Pencil className="size-3" /> {en ? "Edit" : "Sửa"}
          </span>
        </div>
      );
    case "action-delete":
      return (
        <div className="flex items-center justify-between rounded-lg border border-line bg-panel px-3 py-2 text-[12.5px]">
          <span className="truncate font-medium text-ink">Croissant bơ</span>
          <span className="inline-flex items-center gap-1 rounded-md bg-bad-bg px-2 py-1 text-[11.5px] font-semibold text-bad">
            <Trash2 className="size-3" /> {en ? "Delete" : "Xoá"}
          </span>
        </div>
      );
    case "action-restore":
      return (
        <div className="flex items-center justify-between gap-2 rounded-lg border border-line bg-panel px-3 py-2 text-[12px]">
          <span className="flex min-w-0 items-center gap-1.5">
            <span className="truncate font-medium text-ink">Bánh trung thu 2025</span>
            <StatusBadge tone="warn">{en ? "Trashed" : "Đã xoá"}</StatusBadge>
          </span>
          <span className="inline-flex shrink-0 items-center gap-1 rounded-md bg-brand-100 px-2 py-1 text-[11px] font-semibold text-brand-ink">
            <RotateCcw className="size-3" /> {en ? "Restore" : "Khôi phục"}
          </span>
        </div>
      );
    case "action-force-delete":
      return (
        <div className="flex items-center justify-between gap-2 rounded-lg border border-line bg-panel px-3 py-2 text-[12px]">
          <span className="flex min-w-0 items-center gap-1.5">
            <span className="truncate font-medium text-ink">Bánh trung thu 2025</span>
            <StatusBadge tone="warn">{en ? "Trashed" : "Đã xoá"}</StatusBadge>
          </span>
          <span className="inline-flex shrink-0 items-center gap-1 rounded-md bg-bad-bg px-2 py-1 text-[11px] font-semibold text-bad">
            <Trash2 className="size-3" /> {en ? "Delete" : "Xoá hẳn"}
          </span>
        </div>
      );
    case "action-bulk-delete":
      return (
        <div className="flex items-center justify-between rounded-lg border border-line bg-panel px-3 py-2 text-[12px]">
          <span className="inline-flex items-center gap-1.5 font-medium text-ink">
            <span className="grid size-4 place-items-center rounded-xs bg-brand-fill text-on-brand">
              <Check className="size-3" strokeWidth={2.5} />
            </span>
            {en ? "2 selected" : "Đã chọn 2"}
          </span>
          <span className="rounded-md bg-bad-bg px-2 py-1 text-[11px] font-semibold text-bad">
            {en ? "Delete selected" : "Xoá đã chọn"}
          </span>
        </div>
      );
    case "action-custom":
      return (
        <div className="flex items-center justify-between gap-2 rounded-lg border border-line bg-panel px-3 py-2 text-[12px]">
          <span className="font-mono font-semibold text-ink">10482</span>
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-flex items-center gap-1 rounded-md bg-brand-100 px-2 py-1 text-[11px] font-semibold text-brand-ink">
              <Check className="size-3" strokeWidth={2.4} />
              {en ? "Confirm" : "Xác nhận"}
            </span>
            <span className="rounded-md bg-bad-bg px-2 py-1 text-[11px] font-semibold text-bad">
              {en ? "Cancel" : "Huỷ đơn"}
            </span>
          </span>
        </div>
      );
    case "action-export-csv":
      return (
        <div className="flex items-center justify-between gap-2 rounded-lg border border-line bg-panel px-3 py-2 text-[12px]">
          <span className="font-mono text-[11.5px] text-ink-2">don-hang.csv</span>
          <span className="inline-flex shrink-0 items-center gap-1 rounded-ctl border border-line bg-panel-2 px-2.5 py-1 text-[11px] font-semibold text-ink">
            <Download className="size-3" strokeWidth={2} />
            {en ? "Export CSV" : "Xuất CSV"}
          </span>
        </div>
      );
    case "action-import-csv":
      return (
        <div className="flex items-center justify-between gap-2 rounded-lg border border-dashed border-line-2 bg-panel px-3 py-2 text-[12px]">
          <span className="truncate font-mono text-[11.5px] text-ink-2">san-pham.csv</span>
          <span className="inline-flex shrink-0 items-center gap-1 rounded-ctl bg-brand-100 px-2.5 py-1 text-[11px] font-semibold text-brand-ink">
            <Upload className="size-3" strokeWidth={2} />
            {en ? "Import CSV" : "Nhập CSV"}
          </span>
        </div>
      );
    case "widget-stats":
      return (
        <div className="flex items-center justify-between rounded-lg border border-line bg-panel px-3 py-2">
          <div className="flex items-center gap-2.5">
            <IconTile icon="coins" hue="green" size={32} />
            <div>
              <span className="block text-[11px] text-ink-3">{en ? "Revenue" : "Doanh thu"}</span>
              <b className="text-[14px] font-bold text-ink tabular-nums">{en ? "₫128.4M" : "128,4 tr"}</b>
            </div>
          </div>
          <StatusBadge tone="ok">+12,1%</StatusBadge>
        </div>
      );
    case "widget-table":
      return (
        <div className="flex items-center justify-between rounded-lg border border-line bg-panel px-3 py-2 text-[12px]">
          <span className="font-mono font-semibold text-ink">DH-1042</span>
          <span className="text-ink-2 tabular-nums">{en ? "₫815,000" : "815.000 đ"}</span>
          <StatusBadge tone="warn">{en ? "New" : "Mới"}</StatusBadge>
        </div>
      );
    case "widget-chart":
      return (
        <div className="rounded-lg border border-line bg-panel px-3 py-2">
          <div className="flex items-center justify-between gap-2">
            <span className="font-mono text-[12px] font-semibold text-ink tabular-nums">
              {en ? "₫140.6M" : "140,6 tr"}
            </span>
            <StatusBadge tone="ok" dot={false}>
              +14,2%
            </StatusBadge>
          </div>
          <div className="mt-2 flex h-9 items-end gap-1.5">
            <span className="h-4 flex-1 rounded-t-[3px] bg-brand-200" />
            <span className="h-6 flex-1 rounded-t-[3px] bg-brand-200" />
            <span className="h-5 flex-1 rounded-t-[3px] bg-brand-200" />
            <span className="h-7 flex-1 rounded-t-[3px] bg-brand-200" />
            <span className="h-6 flex-1 rounded-t-[3px] bg-brand-200" />
            <span className="h-9 flex-1 rounded-t-[3px] bg-brand" />
          </div>
        </div>
      );
    case "relation-manager":
      return (
        <div className="space-y-1.5 rounded-lg border border-line bg-panel px-3 py-2">
          <div className="flex items-center justify-between gap-2 border-b border-line pb-1.5">
            <span className="text-[11.5px] font-semibold text-ink">
              {en ? "Customer orders" : "Đơn hàng của khách"}
            </span>
            <span className="rounded-md bg-brand-100 px-2 py-0.5 text-[10.5px] font-semibold text-brand-ink">
              {en ? "Create" : "Tạo đơn"}
            </span>
          </div>
          <div className="flex items-center justify-between text-[11px]">
            <span className="font-mono text-ink-2">DH-10482</span>
            <StatusBadge tone="ok" dot={false}>
              {en ? "Paid" : "Đã thanh toán"}
            </StatusBadge>
          </div>
        </div>
      );
    case "custom-page":
      return (
        <div className="space-y-1.5 rounded-lg border border-line bg-panel px-3 py-2">
          <div className="flex items-center justify-between gap-2 border-b border-line pb-1.5">
            <span className="text-[11.5px] font-semibold text-ink">
              {en ? "Shift operations" : "Vận hành ca"}
            </span>
            <StatusBadge tone="info" dot={false}>
              {en ? "3 blocks" : "3 khối"}
            </StatusBadge>
          </div>
          <div className="flex items-center justify-between text-[11px] text-ink-2">
            <span>{en ? "KPIs · Orders · Handover" : "KPI · Đơn mới · Bàn giao"}</span>
          </div>
        </div>
      );
  }
}

export function ComponentGallery({ scope, edition }: { scope: DocGalleryScope; edition: DocEdition }) {
  const { lang, href } = useSiteEnv();
  const { Link } = useTinoLink();
  const en = lang === "en";
  const groups = getGalleryGroups(scope);

  return (
    <div data-component-gallery={scope} className="space-y-8">
      {groups.map((group) => (
        <section key={group.key} className="space-y-3.5">
          {groups.length > 1 && (
            <h3 className="text-[17px] font-bold tracking-[-0.015em] text-ink">
              {COMPONENT_GROUP_LABELS[group.key][lang]}
            </h3>
          )}
          <div className="grid grid-cols-1 items-stretch gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {group.items.map((item) => {
              const builderName = componentDisplayName(item, edition);
              return (
                <Link
                  key={item.id}
                  href={href.docs(item.slug, lang, edition)}
                  data-gallery-card={item.id}
                  className={cx(
                    "group flex min-w-0 flex-col overflow-hidden rounded-[12px] border border-tl-line2 bg-tl-panel transition-colors hover:border-tl-ac",
                    FOCUS_RING,
                  )}
                >
                  <div
                    aria-hidden="true"
                    className="pointer-events-none flex min-h-[104px] flex-col justify-center border-b border-tl-line bg-panel-2/70 p-3.5 select-none"
                  >
                    <MiniPreview kind={item.id} en={en} />
                  </div>
                  <div className="flex flex-1 flex-col justify-between gap-1 p-3.5">
                    <div className="flex items-baseline justify-between gap-2">
                      <code className="font-mono text-[13.5px] font-semibold text-tl-ink group-hover:text-tl-ac">
                        {builderName}
                      </code>
                      <span className="text-[12px] font-medium text-tl-dim">{item.title[lang]}</span>
                    </div>
                    <p className="text-[12.5px] leading-relaxed text-ink-2">{item.summary[lang]}</p>
                  </div>
                </Link>
              );
            })}
          </div>
        </section>
      ))}
    </div>
  );
}
