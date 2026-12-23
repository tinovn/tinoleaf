"use client";
// Live interactive showcases for all 6 Infolist Entries (`renderer/src/nodes/entries`),
// reusing real renderer entry components and `schema/v1/fixtures/infolist-record.shop-order.json`.
import { Button, Card, cx } from "@tino/ui";
import { useMemo, useState } from "react";
import { en as rendererEn } from "../../../renderer/src/i18n/en";
import { vi as rendererVi } from "../../../renderer/src/i18n/vi";
import { EntryNode, type EntryContext, type EntryValue } from "../../../renderer/src/nodes/entries";
import type { BadgeOption, Entry, Scalar } from "../../../renderer/src/schema";
import orderRecordFixture from "../../../schema/v1/fixtures/infolist-record.shop-order.json";
import productDownloadRecordFixture from "../../../schema/v1/fixtures/infolist-record.shop-product-download.json";
import productDownloadPageFixture from "../../../schema/v1/fixtures/page.shop-product-view-download.json";
import { useSiteEnv } from "../env";
import type { DocShowcaseKind } from "../lib/docs-types";
import { ShowcaseFrame } from "./showcase-frame";

const ORDER_DATA = orderRecordFixture.data as Record<string, Scalar>;
const DOWNLOAD_ENTRY_FIXTURE = productDownloadPageFixture.infolist.sections[0]!.entries.find(
  (entry) => entry.name === "original_image",
) as unknown as Entry;

function EntryKeyValueCard({
  title,
  entries,
  data,
  ctx,
  columns = 1,
}: {
  title: string;
  entries: readonly Entry[];
  data: Readonly<Record<string, EntryValue>>;
  ctx: EntryContext;
  columns?: 1 | 2;
}) {
  return (
    <Card title={title} flush>
      {columns === 1 ? (
        <dl>
          {entries.map((entry) => (
            <div
              key={entry.name}
              className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 border-t border-line px-5 py-3 text-sm max-sm:px-4"
            >
              <dt className="text-ink-3">{entry.label}</dt>
              <dd className="min-w-0 text-right font-semibold text-ink">
                <EntryNode entry={entry} value={data[entry.name]} ctx={ctx} />
              </dd>
            </div>
          ))}
        </dl>
      ) : (
        <dl className="grid grid-cols-1 gap-x-6 gap-y-4 border-t border-line px-5 py-4 text-sm sm:grid-cols-2 max-sm:px-4">
          {entries.map((entry) => (
            <div key={entry.name} className={cx("flex min-w-0 flex-col gap-1", (entry.type === "app" || entry.span === "full") && "col-span-full")}>
              <dt className="text-[12.5px] font-medium text-ink-3">{entry.label}</dt>
              <dd className="min-w-0 font-semibold text-ink">
                <EntryNode entry={entry} value={data[entry.name]} ctx={ctx} />
              </dd>
            </div>
          ))}
        </dl>
      )}
    </Card>
  );
}

export function EntryShowcase({ kind }: { kind: DocShowcaseKind }) {
  const { lang } = useSiteEnv();
  const en = lang === "en";
  const text = en ? rendererEn : rendererVi;
  const ctx = useMemo<EntryContext>(() => ({ locale: lang, timezone: "Asia/Ho_Chi_Minh", text }), [lang, text]);

  const [showEmpty, setShowEmpty] = useState(false);
  const [statusVal, setStatusVal] = useState<string>(String(ORDER_DATA.status ?? "new"));
  const [paidVal, setPaidVal] = useState<boolean>(Boolean(ORDER_DATA.paid));
  const [confirmedVal, setConfirmedVal] = useState<boolean>(true);
  const [largeOrder, setLargeOrder] = useState(false);

  const resetAll = () => {
    setShowEmpty(false);
    setStatusVal(String(ORDER_DATA.status ?? "new"));
    setPaidVal(Boolean(ORDER_DATA.paid));
    setConfirmedVal(true);
    setLargeOrder(false);
  };

  if (kind === "entry-text") {
    const downloadEntry: Entry =
      DOWNLOAD_ENTRY_FIXTURE.type === "text"
        ? {
            ...DOWNLOAD_ENTRY_FIXTURE,
            label: en ? "Original image (download)" : DOWNLOAD_ENTRY_FIXTURE.label,
            placeholder: en ? "No file yet" : DOWNLOAD_ENTRY_FIXTURE.placeholder,
          }
        : DOWNLOAD_ENTRY_FIXTURE;
    const entries: Entry[] = [
      { type: "text", name: "code", label: en ? "Order code" : "Mã đơn", mono: true, copyable: true },
      { type: "text", name: "customer.name", label: en ? "Customer" : "Khách hàng", placeholder: en ? "Walk-in customer" : "Khách lẻ" },
      downloadEntry,
      {
        type: "text",
        name: "note",
        label: en ? "Delivery note" : "Ghi chú giao hàng",
        placeholder: en ? "No delivery note" : "Không có ghi chú",
        span: "full",
      },
    ];
    const data: Record<string, Scalar> = {
      code: ORDER_DATA.code ?? "10482",
      "customer.name": showEmpty ? null : (ORDER_DATA["customer.name"] ?? "Lan Nguyễn"),
      original_image: showEmpty ? null : productDownloadRecordFixture.data.original_image,
      note: showEmpty ? null : en ? "Deliver before 11:00 at main lobby" : "Giao trước 11:00 tại sảnh chính",
    };
    const entryCtx: EntryContext = {
      ...ctx,
      urls: showEmpty ? undefined : { original_image: "/images/panel-products.webp" },
    };
    return (
      <ShowcaseFrame valuePreview={data} onReset={resetAll}>
        <div className="space-y-3">
          <div className="flex flex-wrap gap-2">
            <Button size="sm" kind={!showEmpty ? "primary" : "secondary"} onClick={() => setShowEmpty(false)}>
              {en ? "Populated values" : "Có dữ liệu"}
            </Button>
            <Button size="sm" kind={showEmpty ? "primary" : "secondary"} onClick={() => setShowEmpty(true)}>
              {en ? "Empty / placeholder" : "Giá trị trống"}
            </Button>
          </div>
          <EntryKeyValueCard title={en ? "Order details" : "Thông tin đơn hàng"} entries={entries} data={data} ctx={entryCtx} columns={2} />
        </div>
      </ShowcaseFrame>
    );
  }

  if (kind === "entry-number") {
    const entries: Entry[] = [
      { type: "number", name: "items_count", label: en ? "Items" : "Số món", suffix: en ? "items" : "món" },
      { type: "number", name: "weight", label: en ? "Total weight" : "Khối lượng", decimals: 2, suffix: "kg" },
    ];
    const data: Record<string, Scalar> = showEmpty
      ? { items_count: null, weight: null }
      : largeOrder
        ? { items_count: 1240, weight: 18.5 }
        : { items_count: ORDER_DATA.items_count ?? 3, weight: 1.25 };
    return (
      <ShowcaseFrame valuePreview={data} onReset={resetAll}>
        <div className="space-y-3">
          <div className="flex flex-wrap gap-2">
            <Button
              size="sm"
              kind={!showEmpty && !largeOrder ? "primary" : "secondary"}
              onClick={() => {
                setShowEmpty(false);
                setLargeOrder(false);
              }}
            >
              {en ? "Standard order" : "Đơn nhỏ"}
            </Button>
            <Button
              size="sm"
              kind={!showEmpty && largeOrder ? "primary" : "secondary"}
              onClick={() => {
                setShowEmpty(false);
                setLargeOrder(true);
              }}
            >
              {en ? "Wholesale order" : "Đơn số lượng lớn"}
            </Button>
            <Button size="sm" kind={showEmpty ? "primary" : "secondary"} onClick={() => setShowEmpty(true)}>
              {en ? "Empty value" : "Trống"}
            </Button>
          </div>
          <EntryKeyValueCard title={en ? "Quantities" : "Số lượng"} entries={entries} data={data} ctx={ctx} />
        </div>
      </ShowcaseFrame>
    );
  }

  if (kind === "entry-money") {
    const entries: Entry[] = [
      { type: "money", name: "total", label: en ? "Total (VND)" : "Tổng tiền (VND)", currency: "VND" },
      { type: "money", name: "usd_total", label: en ? "Export invoice (USD)" : "Hoá đơn xuất khẩu (USD)", currency: "USD", decimals: 2 },
    ];
    const data: Record<string, Scalar> = largeOrder
      ? { total: 12850000, usd_total: 51495 }
      : { total: ORDER_DATA.total ?? 450000, usd_total: 1850 };
    return (
      <ShowcaseFrame valuePreview={data} onReset={resetAll}>
        <div className="space-y-3">
          <div className="flex flex-wrap gap-2">
            <Button size="sm" kind={!largeOrder ? "primary" : "secondary"} onClick={() => setLargeOrder(false)}>
              {en ? "Retail order" : "Đơn lẻ"}
            </Button>
            <Button size="sm" kind={largeOrder ? "primary" : "secondary"} onClick={() => setLargeOrder(true)}>
              {en ? "Wholesale order" : "Đơn sỉ"}
            </Button>
          </div>
          <EntryKeyValueCard title={en ? "Order value" : "Giá trị đơn"} entries={entries} data={data} ctx={ctx} />
        </div>
      </ShowcaseFrame>
    );
  }

  if (kind === "entry-badge") {
    const options: [BadgeOption, ...BadgeOption[]] = [
      { value: "new", label: en ? "Pending" : "Chờ xử lý", color: "warning" },
      { value: "ship", label: en ? "Shipping" : "Đang giao", color: "info" },
      { value: "done", label: en ? "Completed" : "Hoàn tất", color: "success" },
      { value: "cancel", label: en ? "Cancelled" : "Đã huỷ", color: "danger" },
    ];
    const entries: Entry[] = [{ type: "badge", name: "status", label: en ? "Order status" : "Trạng thái đơn", options }];
    const data: Record<string, Scalar> = { status: statusVal };
    return (
      <ShowcaseFrame valuePreview={data} onReset={resetAll}>
        <div className="space-y-3">
          <div className="flex flex-wrap gap-2">
            {options.map((opt) => (
              <Button
                key={opt.value}
                size="sm"
                kind={statusVal === opt.value ? "primary" : "secondary"}
                onClick={() => setStatusVal(opt.value)}
              >
                {opt.label}
              </Button>
            ))}
            <Button
              size="sm"
              kind={statusVal === "archived" ? "primary" : "secondary"}
              onClick={() => setStatusVal("archived")}
            >
              {en ? "Unmapped value" : "Giá trị chưa ánh xạ"}
            </Button>
          </div>
          <EntryKeyValueCard title={en ? "Fulfilment" : "Xử lý đơn"} entries={entries} data={data} ctx={ctx} />
        </div>
      </ShowcaseFrame>
    );
  }

  if (kind === "entry-boolean") {
    const entries: Entry[] = [
      {
        type: "boolean",
        name: "paid",
        label: en ? "Payment" : "Thanh toán",
        true_label: en ? "Paid" : "Đã thanh toán",
        false_label: en ? "Unpaid" : "Chưa thanh toán",
      },
      { type: "boolean", name: "confirmed", label: en ? "Confirmed" : "Đã xác nhận" },
    ];
    const data: Record<string, Scalar> = { paid: paidVal, confirmed: confirmedVal };
    return (
      <ShowcaseFrame valuePreview={data} onReset={resetAll}>
        <div className="space-y-3">
          <div className="flex flex-wrap gap-2">
            <Button size="sm" kind="secondary" onClick={() => setPaidVal((v) => !v)}>
              {en ? "Toggle payment" : "Đổi trạng thái thanh toán"}
            </Button>
            <Button size="sm" kind="secondary" onClick={() => setConfirmedVal((v) => !v)}>
              {en ? "Toggle confirmed" : "Đổi trạng thái xác nhận"}
            </Button>
          </div>
          <EntryKeyValueCard title={en ? "Verification" : "Trạng thái xác nhận"} entries={entries} data={data} ctx={ctx} />
        </div>
      </ShowcaseFrame>
    );
  }

  if (kind === "entry-image") {
    const sampleGallery = ["/images/panel-products.webp", "/images/panel-form.webp", "/images/panel-dashboard.webp"];
    const imageCtx: EntryContext = {
      ...ctx,
      resolveFileUrl: (field, index) =>
        field === "gallery" ? (sampleGallery[index ?? 0] ?? sampleGallery[0]) : "/images/panel-products.webp",
    };
    const entries: Entry[] = [
      { type: "image", name: "image_path", label: en ? "Cover image" : "Ảnh đại diện" },
      { type: "image", name: "gallery", label: en ? "Gallery" : "Thư viện ảnh", multiple: true, span: "full" },
    ];
    const data: Record<string, EntryValue> = showEmpty
      ? { image_path: null, gallery: [] }
      : {
          image_path: "products/covers/0193c8f29a.webp",
          gallery: ["products/gallery/1.webp", "products/gallery/2.webp", "products/gallery/3.webp"],
        };
    return (
      <ShowcaseFrame valuePreview={data} onReset={resetAll}>
        <div className="space-y-3">
          <div className="flex flex-wrap gap-2">
            <Button size="sm" kind={!showEmpty ? "primary" : "secondary"} onClick={() => setShowEmpty(false)}>
              {en ? "With images" : "Có ảnh"}
            </Button>
            <Button size="sm" kind={showEmpty ? "primary" : "secondary"} onClick={() => setShowEmpty(true)}>
              {en ? "Empty value" : "Trống"}
            </Button>
          </div>
          <EntryKeyValueCard
            title={en ? "Product media (click to enlarge)" : "Hình ảnh sản phẩm (bấm để xem lớn)"}
            entries={entries}
            data={data}
            ctx={imageCtx}
            columns={2}
          />
        </div>
      </ShowcaseFrame>
    );
  }

  const dateEntries: Entry[] = [
    { type: "date", name: "delivery_date", label: en ? "Delivery date" : "Ngày giao", format: "date" },
    { type: "date", name: "placed_at", label: en ? "Placed at (+07:00)" : "Đặt lúc (+07:00)", format: "datetime" },
  ];
  const dateData: Record<string, Scalar> = showEmpty
    ? { delivery_date: null, placed_at: null }
    : { delivery_date: "2026-12-15", placed_at: ORDER_DATA.placed_at ?? "2026-12-14T09:30:00+07:00" };

  return (
    <ShowcaseFrame valuePreview={dateData} onReset={resetAll}>
      <div className="space-y-3">
        <div className="flex flex-wrap gap-2">
          <Button size="sm" kind={!showEmpty ? "primary" : "secondary"} onClick={() => setShowEmpty(false)}>
            {en ? "With timestamps" : "Có thời gian"}
          </Button>
          <Button size="sm" kind={showEmpty ? "primary" : "secondary"} onClick={() => setShowEmpty(true)}>
            {en ? "Empty value" : "Trống"}
          </Button>
        </div>
        <EntryKeyValueCard title={en ? "Timeline" : "Mốc thời gian"} entries={dateEntries} data={dateData} ctx={ctx} />
      </div>
    </ShowcaseFrame>
  );
}
