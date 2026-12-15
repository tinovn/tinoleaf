"use client";
// Live interactive showcases for Row/Bulk Actions (`EditAction`, `DeleteAction`, `BulkDeleteAction`) and
// Dashboard Widgets (`StatsWidget`, `TableWidget`) using `schema/v1/fixtures` data and real renderer formatters.
import { Button, CardLink, ConfirmDialog, DataTable, Kpi, KpiGrid, useToast, type Hue, type MenuItem, type Tone } from "@tino/ui";
import { Trash2 } from "lucide-react";
import { useMemo, useState } from "react";
import { formatMoneyCompact, formatNumber, formatPercent } from "../../../renderer/src/format";
import { en as rendererEn } from "../../../renderer/src/i18n/en";
import { vi as rendererVi } from "../../../renderer/src/i18n/vi";
import { tableColumns } from "../../../renderer/src/nodes/columns";
import type { Color, Column, Row, Stat } from "../../../renderer/src/schema";
import rowsFixture from "../../../schema/v1/fixtures/rows.shop-products.json";
import statsFixture from "../../../schema/v1/fixtures/stats-data.shop.json";
import ordersFixture from "../../../schema/v1/fixtures/table-widget-data.shop-orders.json";
import { useSiteEnv } from "../env";
import type { DocShowcaseKind } from "../lib/docs-types";
import { ShowcaseFrame } from "./showcase-frame";

const HUE: Record<Color, Hue> = { success: "green", warning: "amber", danger: "red", info: "blue", neutral: "slate" };
const TONE: Record<Color, Tone> = { success: "ok", warning: "warn", danger: "bad", info: "info", neutral: "off" };

const ACTION_INITIAL_ROWS: Row[] = [
  { ...rowsFixture.data[0]! },
  { ...rowsFixture.data[1]! },
  { ...rowsFixture.data[2]!, _can: { update: false, delete: true } },
];

const WIDGET_ORDER_ROWS: Row[] = [
  ...(ordersFixture.data as Row[]),
  { _key: "1041", _can: { update: true, delete: false }, code: "DH-1041", items_label: "2 món", "customer.name": "Trần Minh Khoa", total: 460000, status: "paid", placed_at: "2026-12-14T08:40:00+07:00" },
  { _key: "1040", _can: { update: true, delete: false }, code: "DH-1040", items_label: "5 món", "customer.name": "Nguyễn Phương Thảo", total: 1250000, status: "ship", placed_at: "2026-12-13T17:20:00+07:00" },
];

function formatStat(stat: Stat, locale: "vi" | "en"): string {
  if (stat.format === "money") return formatMoneyCompact(stat.value, stat.currency ?? "VND", locale, stat.decimals ?? 0);
  if (stat.format === "percent") return formatPercent(stat.value, locale, stat.decimals);
  return formatNumber(stat.value, locale, stat.decimals);
}

export function ActionAndWidgetShowcase({ kind }: { kind: DocShowcaseKind }) {
  const { lang } = useSiteEnv();
  const en = lang === "en";
  const text = en ? rendererEn : rendererVi;
  const toast = useToast();
  const cellCtx = useMemo(() => ({ locale: lang, timezone: "Asia/Ho_Chi_Minh", text }), [lang, text]);

  const [rows, setRows] = useState<Row[]>(ACTION_INITIAL_ROWS);
  const [selected, setSelected] = useState<Set<string>>(() => new Set(["1", "2"]));
  const [deleteTarget, setDeleteTarget] = useState<{ kind: "one"; key: string; name: string } | { kind: "many"; keys: string[] } | null>(null);

  const productCols = useMemo(() => {
    const cols: Column[] = [
      { type: "text", name: "name", label: en ? "Product" : "Sản phẩm", description: "sku" },
      { type: "money", name: "price", label: en ? "Price" : "Giá", currency: "VND" },
      { type: "number", name: "stock", label: en ? "Stock" : "Tồn kho", suffix: en ? "pcs" : "cái" },
    ];
    return tableColumns(cols, cellCtx).columns;
  }, [en, cellCtx]);

  const orderCols = useMemo(() => {
    const cols: Column[] = [
      { type: "text", name: "code", label: en ? "Order" : "Mã đơn", mono: true, description: "items_label" },
      { type: "text", name: "customer.name", label: en ? "Customer" : "Khách hàng" },
      { type: "money", name: "total", label: en ? "Total" : "Tổng tiền", currency: "VND" },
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
    ];
    return tableColumns(cols, cellCtx).columns;
  }, [en, cellCtx]);

  if (kind === "widget-stats") {
    const stats = statsFixture.stats as Stat[];
    return (
      <ShowcaseFrame>
        <div>
          <h3 className="mb-3 text-base font-semibold text-ink">{en ? "Monthly overview" : "Tổng quan tháng này"}</h3>
          <KpiGrid>
            {stats.map((stat, i) => (
              <Kpi
                key={i}
                label={stat.label}
                value={formatStat(stat, lang)}
                icon={stat.icon ?? "activity"}
                hue={HUE[stat.color ?? "neutral"]}
                chip={stat.badge?.label}
                tone={stat.badge ? TONE[stat.badge.color] : undefined}
                note={stat.description}
              />
            ))}
          </KpiGrid>
        </div>
      </ShowcaseFrame>
    );
  }

  if (kind === "widget-table") {
    const title = en ? "Latest orders" : "Đơn mới nhất";
    return (
      <ShowcaseFrame>
        <DataTable
          caption={title}
          title={title}
          actions={
            <CardLink
              href="#xem-tat-ca"
              onClick={(e) => {
                e.preventDefault();
                toast({ tone: "info", title: en ? "Navigates to /admin/orders" : "Chuyển tới danh sách /admin/orders" });
              }}
            >
              {text.widgetAll}
            </CardLink>
          }
          mode="client"
          mobile="cards"
          columns={orderCols}
          rows={WIDGET_ORDER_ROWS}
          rowKey={(r) => r._key}
          pageSizes={[5]}
          defaultState={{ pageSize: 5 }}
        />
      </ShowcaseFrame>
    );
  }

  const singular = en ? "product" : "sản phẩm";
  const resetRows = () => {
    setRows(ACTION_INITIAL_ROWS);
    setSelected(new Set(["1", "2"]));
    setDeleteTarget(null);
  };

  const rowActions = (row: Row): MenuItem[] => {
    const items: MenuItem[] = [];
    if ((kind === "action-edit" || kind === "action-bulk-delete") && row._can.update) {
      items.push({
        key: "edit",
        label: text.edit,
        onSelect: () =>
          toast({
            tone: "info",
            title: en ? `Opens /admin/products/${row._key}/edit` : `Mở trang sửa /admin/products/${row._key}/edit`,
          }),
      });
    }
    if ((kind === "action-delete" || kind === "action-bulk-delete") && row._can.delete) {
      items.push({
        key: "delete",
        label: text.delete,
        tone: "danger",
        onSelect: () => setDeleteTarget({ kind: "one", key: row._key, name: String(row.name ?? row._key) }),
      });
    }
    return items;
  };

  const confirmDelete = () => {
    if (!deleteTarget) return;
    if (deleteTarget.kind === "one") {
      setRows((prev) => prev.filter((r) => r._key !== deleteTarget.key));
      toast({ tone: "ok", title: text.deleted(singular) });
    } else {
      const targetSet = new Set(deleteTarget.keys);
      const allowed = rows.filter((r) => targetSet.has(r._key) && r._can.delete).map((r) => r._key);
      const skipped = deleteTarget.keys.length - allowed.length;
      const allowedSet = new Set(allowed);
      setRows((prev) => prev.filter((r) => !allowedSet.has(r._key)));
      setSelected(new Set());
      toast({
        tone: skipped > 0 ? "warn" : "ok",
        title:
          skipped > 0
            ? en
              ? `Deleted ${allowed.length} of ${deleteTarget.keys.length} records (${skipped} denied by policy)`
              : `Đã xoá ${allowed.length} trong ${deleteTarget.keys.length} bản ghi (${skipped} dòng không có quyền xoá)`
            : en
              ? `Deleted ${allowed.length} records`
              : `Đã xoá ${allowed.length} bản ghi`,
      });
    }
    setDeleteTarget(null);
  };

  return (
    <ShowcaseFrame onReset={kind !== "action-edit" ? resetRows : undefined}>
      <DataTable
        caption={en ? "Products" : "Sản phẩm"}
        mode="client"
        mobile="cards"
        columns={productCols}
        rows={rows}
        rowKey={(r) => r._key}
        pageSizes={[10]}
        defaultState={{ pageSize: 10 }}
        rowActions={rowActions}
        rowActionsLabel={(r) => text.rowActions(String(r.name ?? r._key))}
        selection={
          kind === "action-bulk-delete"
            ? {
                selected,
                onChange: setSelected,
                bulkActions: (
                  <Button
                    kind="danger"
                    size="sm"
                    icon={<Trash2 aria-hidden="true" className="size-4" strokeWidth={2} />}
                    onClick={() => setDeleteTarget({ kind: "many", keys: [...selected] })}
                  >
                    {text.deleteSelected}
                  </Button>
                ),
              }
            : undefined
        }
      />
      <ConfirmDialog
        open={deleteTarget !== null}
        onClose={() => setDeleteTarget(null)}
        tone="danger"
        title={
          deleteTarget?.kind === "many"
            ? text.bulkDeleteTitle(formatNumber(deleteTarget.keys.length, lang), singular)
            : text.deleteTitle(singular)
        }
        description={deleteTarget?.kind === "one" ? text.deleteText(deleteTarget.name) : text.bulkDeleteText}
        confirmLabel={text.delete}
        cancelLabel={text.formCancel}
        onConfirm={confirmDelete}
      />
    </ShowcaseFrame>
  );
}
