"use client";
// Live interactive showcases for Row/Bulk/Custom Actions (`EditAction`, `DeleteAction`, `BulkDeleteAction`, `Action`)
// and Dashboard Widgets (`StatsWidget`, `TableWidget`) using `schema/v1/fixtures` data and real renderer formatters.
import {
  Banner,
  Button,
  Card,
  CardLink,
  ConfirmDialog,
  DataTable,
  Dialog,
  DuoIcon,
  FieldRow,
  FormGrid,
  Kpi,
  KpiGrid,
  PageHeader,
  SaveBar,
  SelectInput,
  StatusBadge,
  Switch,
  Textarea,
  useToast,
  type Hue,
  type MenuItem,
  type Tone,
} from "@tino/ui";
import { Check, ExternalLink, RotateCcw, Trash2 } from "lucide-react";
import { useId, useMemo, useState } from "react";
import { formatMoneyCompact, formatNumber, formatPercent } from "../../../renderer/src/format";
import { en as rendererEn } from "../../../renderer/src/i18n/en";
import { vi as rendererVi } from "../../../renderer/src/i18n/vi";
import { tableColumns } from "../../../renderer/src/nodes/columns";
import type { Color, Column, Row, Stat } from "../../../renderer/src/schema";
import editLinkActionFixture from "../../../schema/v1/fixtures/page.shop-products-edit-link-action.json";
import orderRowLinkActionFixture from "../../../schema/v1/fixtures/page.shop-orders-row-link-action.json";
import orderActionUrlsFixture from "../../../schema/v1/fixtures/rows.shop-orders-action-urls.json";
import orderRowsFixture from "../../../schema/v1/fixtures/rows.shop-orders.json";
import rowsFixture from "../../../schema/v1/fixtures/rows.shop-products.json";
import trashedRowsFixture from "../../../schema/v1/fixtures/rows.shop-products-trashed.json";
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

const HEADER_LINK_ACTION = editLinkActionFixture.actions[0]!;
const ROW_LINK_ACTION = orderRowLinkActionFixture.table.actions.find(
  (a): a is { type: "custom"; name: string; label: string; icon: string; link: boolean; new_tab: boolean } =>
    a.type === "custom" && "link" in a && Boolean(a.link),
)!;
const ORDER_ACTION_URLS_BY_KEY = new Map(
  (orderActionUrlsFixture.data as unknown as Row[]).map((r) => [r._key, r]),
);

const CUSTOM_ACTION_INITIAL_ROWS: Row[] = [
  {
    ...(orderRowsFixture.data[0] as Row),
    _can: {
      ...(orderRowsFixture.data[0] as Row)._can,
      actions: {
        ...(orderRowsFixture.data[0] as Row)._can.actions,
        ...ORDER_ACTION_URLS_BY_KEY.get("1")?._can.actions,
      },
    },
    _action_urls: ORDER_ACTION_URLS_BY_KEY.get("1")?._action_urls
      ? { [ROW_LINK_ACTION.name]: "/rust/admin?customer=1" }
      : undefined,
  },
  {
    _key: "3",
    _can: {
      view: true,
      update: true,
      delete: false,
      actions: { "confirm-order": false, "cancel-order": true, [ROW_LINK_ACTION.name]: true },
    },
    _action_urls: { [ROW_LINK_ACTION.name]: "/rust/admin?customer=3" },
    code: "10483",
    "customer.name": "Hoàng Minh",
    status: "ship",
    total: 620000,
  },
  { ...(orderRowsFixture.data[1] as Row) },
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

function CustomActionShowcase() {
  const { lang } = useSiteEnv();
  const en = lang === "en";
  const text = en ? rendererEn : rendererVi;
  const toast = useToast();
  const reasonId = useId();
  const reasonErrorId = useId();
  const cellCtx = useMemo(() => ({ locale: lang, timezone: "Asia/Ho_Chi_Minh", text }), [lang, text]);

  const [orders, setOrders] = useState<Row[]>(CUSTOM_ACTION_INITIAL_ROWS);
  const [selected, setSelected] = useState<Set<string>>(() => new Set(["1", "3"]));
  const [confirmOrder, setConfirmOrder] = useState<Row | null>(null);
  const [cancelOrder, setCancelOrder] = useState<Row | null>(null);
  const [cancelReason, setCancelReason] = useState("");
  const [cancelRestock, setCancelRestock] = useState(true);
  const [cancelError, setCancelError] = useState<string | null>(null);
  const [bulkPaidOpen, setBulkPaidOpen] = useState(false);

  const cols = useMemo(() => {
    const defs: Column[] = [
      { type: "text", name: "code", label: en ? "Order" : "Mã đơn", mono: true },
      { type: "text", name: "customer.name", label: en ? "Customer" : "Khách hàng" },
      {
        type: "badge",
        name: "status",
        label: en ? "Status" : "Trạng thái",
        options: [
          { value: "new", label: en ? "Pending" : "Chờ xử lý", color: "warning" },
          { value: "ship", label: en ? "Shipping" : "Đang giao", color: "info" },
          { value: "paid", label: en ? "Paid" : "Đã thanh toán", color: "success" },
          { value: "done", label: en ? "Completed" : "Hoàn tất", color: "success" },
          { value: "cancel", label: en ? "Cancelled" : "Đã huỷ", color: "danger" },
        ],
      },
      { type: "money", name: "total", label: en ? "Total" : "Tổng tiền", currency: "VND" },
    ];
    return tableColumns(defs, cellCtx).columns;
  }, [en, cellCtx]);

  const reset = () => {
    setOrders(CUSTOM_ACTION_INITIAL_ROWS);
    setSelected(new Set(["1", "3"]));
    setConfirmOrder(null);
    setCancelOrder(null);
    setCancelReason("");
    setCancelRestock(true);
    setCancelError(null);
    setBulkPaidOpen(false);
  };

  const openCancel = (row: Row) => {
    setCancelOrder(row);
    setCancelReason("");
    setCancelRestock(true);
    setCancelError(null);
  };

  const runConfirmOrder = () => {
    if (!confirmOrder) return;
    setOrders((prev) =>
      prev.map((row) =>
        row._key === confirmOrder._key
          ? {
              ...row,
              status: "ship",
              _can: { ...row._can, actions: { ...row._can.actions, "confirm-order": false, "cancel-order": true } },
            }
          : row,
      ),
    );
    toast({
      tone: "ok",
      title: en ? `Order #${String(confirmOrder.code)} confirmed` : `Đã xác nhận đơn #${String(confirmOrder.code)}`,
      text: en ? "Status moved to Shipping." : "Đơn đã chuyển sang trạng thái Đang giao.",
    });
    setConfirmOrder(null);
  };

  const runCancelOrder = () => {
    if (!cancelOrder) return;
    const trimmed = cancelReason.trim();
    if ([...trimmed].length < 10) {
      setCancelError(en ? "Reason must be at least 10 characters." : "Lý do huỷ phải có ít nhất 10 ký tự.");
      document.getElementById(reasonId)?.focus();
      return;
    }
    setOrders((prev) =>
      prev.map((row) =>
        row._key === cancelOrder._key
          ? {
              ...row,
              status: "cancel",
              _can: { ...row._can, actions: { ...row._can.actions, "confirm-order": false, "cancel-order": false } },
            }
          : row,
      ),
    );
    toast({
      tone: "warn",
      title: en ? `Order #${String(cancelOrder.code)} cancelled` : `Đã huỷ đơn #${String(cancelOrder.code)}`,
      text: cancelRestock
        ? en
          ? "Inventory restored to stock."
          : "Đã hoàn lại tồn kho cho sản phẩm."
        : en
          ? "Cancelled without restocking."
          : "Đã huỷ và giữ nguyên tồn kho.",
    });
    setCancelOrder(null);
  };

  const runBulkPaid = () => {
    let updated = 0;
    let skipped = 0;
    setOrders((prev) =>
      prev.map((row) => {
        if (!selected.has(row._key)) return row;
        if (row.status === "new" || row.status === "ship") {
          updated++;
          return {
            ...row,
            status: "paid",
            _can: { ...row._can, actions: { ...row._can.actions, "confirm-order": false, "cancel-order": true } },
          };
        }
        skipped++;
        return row;
      }),
    );
    setSelected(new Set());
    setBulkPaidOpen(false);
    toast({
      tone: skipped > 0 ? "warn" : "ok",
      title:
        skipped > 0
          ? en
            ? `Marked ${updated} paid (${skipped} skipped by can_run)`
            : `Đã đánh dấu ${updated} đơn đã thanh toán (${skipped} đơn bỏ qua theo quyền)`
          : en
            ? `Marked ${updated} orders as paid`
            : `Đã đánh dấu ${updated} đơn đã thanh toán`,
    });
  };

  const rowActions = (row: Row): MenuItem[] => {
    const items: MenuItem[] = [];
    if (row._can.actions?.["confirm-order"] === true) {
      items.push({
        key: "confirm-order",
        label: en ? "Confirm & ship" : "Xác nhận & giao",
        icon: <DuoIcon name="check" aria-hidden="true" className="size-[18px]" />,
        onSelect: () => setConfirmOrder(row),
      });
    }
    if (row._can.actions?.[ROW_LINK_ACTION.name] === true && row._action_urls?.[ROW_LINK_ACTION.name]) {
      items.push({
        key: ROW_LINK_ACTION.name,
        label: (
          <span className="inline-flex min-w-0 max-w-full items-center gap-1.5">
            <span className="truncate">{en ? "View customer" : ROW_LINK_ACTION.label}</span>
            {" "}
            <ExternalLink aria-hidden="true" className="size-3.5 shrink-0" strokeWidth={2} />
            <span className="sr-only">{text.opensNewTab}</span>
          </span>
        ),
        icon: <DuoIcon name="user" aria-hidden="true" className="size-[18px]" />,
        href: row._action_urls[ROW_LINK_ACTION.name],
      });
    }
    if (row._can.actions?.["cancel-order"] === true) {
      items.push({
        key: "cancel-order",
        label: en ? "Cancel order" : "Huỷ đơn",
        icon: <DuoIcon name="warning" aria-hidden="true" className="size-[18px]" />,
        tone: "danger",
        onSelect: () => openCancel(row),
      });
    }
    return items;
  };

  const firstPending = orders.find((row) => row._can.actions?.["confirm-order"] === true) ?? null;
  const firstCancellable = orders.find((row) => row._can.actions?.["cancel-order"] === true) ?? null;

  return (
    <ShowcaseFrame onReset={reset}>
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-end gap-2">
          <Button
            kind="secondary"
            size="sm"
            href="/rust/admin?category=1"
            icon={<DuoIcon name="tag" aria-hidden="true" className="size-4" />}
          >
            {en ? "View category" : HEADER_LINK_ACTION.label}
          </Button>
          <Button
            kind="secondary"
            size="sm"
            icon={<DuoIcon name="check" aria-hidden="true" className="size-4" />}
            disabled={!firstPending}
            onClick={() => firstPending && setConfirmOrder(firstPending)}
          >
            {en ? "Try confirm modal" : "Mở hộp xác nhận"}
          </Button>
          <Button
            kind="danger"
            size="sm"
            icon={<DuoIcon name="warning" aria-hidden="true" className="size-4" />}
            disabled={!firstCancellable}
            onClick={() => firstCancellable && openCancel(firstCancellable)}
          >
            {en ? "Try form modal" : "Mở hộp thoại form"}
          </Button>
        </div>
        <DataTable
          caption={en ? "Orders with custom actions" : "Đơn hàng có thao tác tự định nghĩa"}
          mode="client"
          mobile="cards"
          columns={cols}
          rows={orders}
          rowKey={(r) => r._key}
          pageSizes={[10]}
          defaultState={{ pageSize: 10 }}
          rowActions={rowActions}
          rowActionsLabel={(r) => text.rowActions(String(r.code ?? r._key))}
          selection={{
            selected,
            onChange: setSelected,
            bulkActions: (
              <Button
                kind="secondary"
                size="sm"
                icon={<DuoIcon name="check" aria-hidden="true" className="size-4" />}
                onClick={() => setBulkPaidOpen(true)}
              >
                {en ? "Mark as paid" : "Đánh dấu đã thanh toán"}
              </Button>
            ),
          }}
        />
      </div>

      <ConfirmDialog
        open={confirmOrder !== null}
        onClose={() => setConfirmOrder(null)}
        tone="primary"
        title={en ? "Confirm order?" : "Xác nhận đơn hàng?"}
        description={
          confirmOrder
            ? en
              ? `Order #${String(confirmOrder.code)} will move to Shipping.`
              : `Đơn #${String(confirmOrder.code)} sẽ chuyển sang trạng thái Đang giao.`
            : undefined
        }
        confirmLabel={en ? "Confirm & ship" : "Xác nhận & giao"}
        cancelLabel={text.formCancel}
        onConfirm={runConfirmOrder}
      />

      <ConfirmDialog
        open={bulkPaidOpen}
        onClose={() => setBulkPaidOpen(false)}
        tone="primary"
        title={en ? "Mark selected orders as paid?" : "Đánh dấu các đơn đã chọn là đã thanh toán?"}
        description={
          en
            ? "Completed or cancelled orders are skipped by can_run."
            : "Các đơn đã hoàn tất hoặc đã huỷ sẽ được bỏ qua theo quyền can_run."
        }
        confirmLabel={en ? "Mark as paid" : "Đánh dấu đã thanh toán"}
        cancelLabel={text.formCancel}
        onConfirm={runBulkPaid}
      />

      <Dialog
        open={cancelOrder !== null}
        onClose={() => setCancelOrder(null)}
        closeOnBackdrop={false}
        title={en ? "Cancel order" : "Huỷ đơn hàng"}
        description={
          cancelOrder
            ? en
              ? `Enter a reason (at least 10 characters) to cancel #${String(cancelOrder.code)}.`
              : `Nhập lý do (tối thiểu 10 ký tự) để huỷ đơn #${String(cancelOrder.code)}.`
            : undefined
        }
        footer={
          <>
            <Button kind="secondary" onClick={() => setCancelOrder(null)}>
              {text.formCancel}
            </Button>
            <Button kind="danger" onClick={runCancelOrder}>
              {en ? "Cancel order" : "Huỷ đơn"}
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-4">
          <div className="flex flex-col gap-1.5">
            <label htmlFor={reasonId} className="text-sm font-semibold text-ink">
              {en ? "Cancellation reason" : "Lý do huỷ"}
            </label>
            <Textarea
              id={reasonId}
              rows={3}
              value={cancelReason}
              onChange={(e) => {
                setCancelReason(e.target.value);
                if (cancelError) setCancelError(null);
              }}
              invalid={Boolean(cancelError)}
              aria-describedby={cancelError ? reasonErrorId : undefined}
              placeholder={en ? "Customer requested a new delivery date..." : "Khách yêu cầu đổi lịch giao hàng..."}
            />
            {cancelError && (
              <p id={reasonErrorId} className="text-[13px] leading-normal text-bad">
                {cancelError}
              </p>
            )}
          </div>
          <FieldRow label={en ? "Restock inventory" : "Hoàn tồn kho"} className="border-t-0! py-1!">
            <Switch
              checked={cancelRestock}
              onChange={setCancelRestock}
              label={en ? "Restock inventory" : "Hoàn tồn kho"}
            />
          </FieldRow>
        </div>
      </Dialog>
    </ShowcaseFrame>
  );
}

const TRASHED_INITIAL_ROWS: Row[] = trashedRowsFixture.data.map((row) => ({ ...(row as Row) }));

function TrashActionShowcase({ mode }: { mode: "restore" | "force-delete" }) {
  const { lang } = useSiteEnv();
  const en = lang === "en";
  const text = en ? rendererEn : rendererVi;
  const toast = useToast();
  const cellCtx = useMemo(() => ({ locale: lang, timezone: "Asia/Ho_Chi_Minh", text }), [lang, text]);
  const singular = en ? "product" : "sản phẩm";

  const [rows, setRows] = useState<Row[]>(TRASHED_INITIAL_ROWS);
  const [selected, setSelected] = useState<Set<string>>(() => new Set(["15"]));
  const [forceTarget, setForceTarget] = useState<
    { kind: "one"; key: string; name: string } | { kind: "many"; keys: string[] } | null
  >(null);

  const cols = useMemo(() => {
    const defs: Column[] = [
      { type: "text", name: "name", label: en ? "Product" : "Sản phẩm", description: "sku" },
      { type: "text", name: "category.name", label: en ? "Category" : "Danh mục" },
      { type: "money", name: "price", label: en ? "Price" : "Giá bán", currency: "VND" },
    ];
    const built = tableColumns(defs, cellCtx).columns;
    const [first, ...rest] = built;
    const baseCell = first!.cell;
    return [
      {
        ...first!,
        cell: (row: Row) => (
          <span className="inline-flex flex-wrap items-center gap-2">
            <span>{baseCell(row)}</span>
            <StatusBadge tone="warn">{text.trashedBadge}</StatusBadge>
          </span>
        ),
      },
      ...rest,
    ];
  }, [en, cellCtx, text.trashedBadge]);

  const reset = () => {
    setRows(TRASHED_INITIAL_ROWS);
    setSelected(new Set(["15"]));
    setForceTarget(null);
  };

  const restoreKeys = (keys: string[]) => {
    const set = new Set(keys);
    const count = rows.filter((r) => set.has(r._key) && r._can.restore).length;
    setRows((prev) => prev.filter((r) => !set.has(r._key)));
    setSelected(new Set());
    toast({
      tone: "ok",
      title:
        count === 1
          ? en
            ? "Product restored from trash"
            : "Đã khôi phục sản phẩm khỏi thùng rác"
          : en
            ? `Restored ${count} products from trash`
            : `Đã khôi phục ${count} sản phẩm khỏi thùng rác`,
    });
  };

  const confirmForceDelete = () => {
    if (!forceTarget) return;
    if (forceTarget.kind === "one") {
      setRows((prev) => prev.filter((r) => r._key !== forceTarget.key));
      toast({
        tone: "ok",
        title: en ? `Permanently deleted "${forceTarget.name}"` : `Đã xoá vĩnh viễn "${forceTarget.name}"`,
      });
    } else {
      const set = new Set(forceTarget.keys);
      const allowed = rows.filter((r) => set.has(r._key) && r._can.force_delete).map((r) => r._key);
      const skipped = forceTarget.keys.length - allowed.length;
      const allowedSet = new Set(allowed);
      setRows((prev) => prev.filter((r) => !allowedSet.has(r._key)));
      setSelected(new Set());
      toast({
        tone: skipped > 0 ? "warn" : "ok",
        title:
          skipped > 0
            ? en
              ? `Permanently deleted ${allowed.length} of ${forceTarget.keys.length} products (${skipped} denied)`
              : `Đã xoá vĩnh viễn ${allowed.length} trong ${forceTarget.keys.length} sản phẩm (${skipped} bị từ chối quyền)`
            : en
              ? `Permanently deleted ${allowed.length} products`
              : `Đã xoá vĩnh viễn ${allowed.length} sản phẩm`,
      });
    }
    setForceTarget(null);
  };

  const rowActions = (row: Row): MenuItem[] => {
    const items: MenuItem[] = [];
    if (mode === "restore" && row._can.restore) {
      items.push({
        key: "restore",
        label: text.restore,
        icon: <RotateCcw aria-hidden="true" className="size-4 shrink-0" strokeWidth={2} />,
        onSelect: () => restoreKeys([row._key]),
      });
    }
    if (mode === "force-delete" && row._can.force_delete) {
      items.push({
        key: "force_delete",
        label: text.forceDelete,
        icon: <Trash2 aria-hidden="true" className="size-4 shrink-0" strokeWidth={2} />,
        tone: "danger",
        onSelect: () => setForceTarget({ kind: "one", key: row._key, name: String(row.name ?? row._key) }),
      });
    }
    return items;
  };

  return (
    <ShowcaseFrame onReset={reset}>
      <div className="space-y-3">
        {mode === "restore" && rows.length > 0 && (
          <Banner
            tone="warn"
            title={text.trashedBannerTitle}
            action={
              <Button
                kind="secondary"
                size="sm"
                icon={<RotateCcw aria-hidden="true" className="size-4" strokeWidth={2} />}
                onClick={() => restoreKeys([rows[0]!._key])}
              >
                {text.restore}
              </Button>
            }
          />
        )}
        <DataTable
          caption={en ? "Trashed products" : "Sản phẩm trong thùng rác"}
          mode="client"
          mobile="cards"
          columns={cols}
          rows={rows}
          rowKey={(r) => r._key}
          pageSizes={[10]}
          defaultState={{ pageSize: 10 }}
          rowActions={rowActions}
          rowActionsLabel={(r) => text.rowActions(String(r.name ?? r._key))}
          selection={{
            selected,
            onChange: setSelected,
            bulkActions:
              mode === "restore" ? (
                <Button
                  kind="secondary"
                  size="sm"
                  icon={<RotateCcw aria-hidden="true" className="size-4" strokeWidth={2} />}
                  onClick={() => restoreKeys([...selected])}
                >
                  {text.restoreSelected}
                </Button>
              ) : (
                <Button
                  kind="danger"
                  size="sm"
                  icon={<Trash2 aria-hidden="true" className="size-4" strokeWidth={2} />}
                  onClick={() => setForceTarget({ kind: "many", keys: [...selected] })}
                >
                  {text.forceDeleteSelected}
                </Button>
              ),
          }}
        />
      </div>
      {forceTarget?.kind === "one" ? (
        <ConfirmDialog
          open
          onClose={() => setForceTarget(null)}
          kind="type-name"
          name={forceTarget.name}
          tone="danger"
          closeOnBackdrop={false}
          title={text.forceDeleteTitle(singular)}
          description={text.forceDeleteText(forceTarget.name)}
          confirmLabel={text.forceDelete}
          cancelLabel={text.formCancel}
          onConfirm={confirmForceDelete}
        />
      ) : (
        <ConfirmDialog
          open={forceTarget !== null}
          onClose={() => setForceTarget(null)}
          kind="confirm"
          tone="danger"
          closeOnBackdrop={false}
          title={forceTarget ? text.bulkForceDeleteTitle(formatNumber(forceTarget.keys.length, lang), singular) : ""}
          description={text.bulkForceDeleteText}
          confirmLabel={text.forceDelete}
          cancelLabel={text.formCancel}
          onConfirm={confirmForceDelete}
        />
      )}
    </ShowcaseFrame>
  );
}

function CustomPageShowcase() {
  const { lang } = useSiteEnv();
  const en = lang === "en";
  const text = en ? rendererEn : rendererVi;
  const toast = useToast();
  const shiftId = useId();
  const noteId = useId();
  const noteErrId = useId();
  const cellCtx = useMemo(() => ({ locale: lang, timezone: "Asia/Ho_Chi_Minh", text }), [lang, text]);

  const initialNote = en
    ? "Cold storage verified; 2 trays of croissants ready for the evening shift."
    : "Đã kiểm kho lạnh và chuẩn bị 2 khay bánh sừng bò cho ca tối.";
  const [shift, setShift] = useState("morning");
  const [note, setNote] = useState(initialNote);
  const [savedShift, setSavedShift] = useState("morning");
  const [savedNote, setSavedNote] = useState(initialNote);
  const [noteErr, setNoteErr] = useState<string | null>(null);

  const dirty = shift !== savedShift || note !== savedNote;

  const urgentRows: Row[] = useMemo(
    () => [
      {
        _key: "10482",
        _can: { view: true, update: false, delete: false },
        code: "DH-10482",
        "customer.name": "Nguyễn Thị Lan",
        total: 320000,
      },
      {
        _key: "10485",
        _can: { view: true, update: false, delete: false },
        code: "DH-10485",
        "customer.name": "Trần Minh Khoa",
        total: 495000,
      },
    ],
    [],
  );

  const urgentCols = useMemo(() => {
    const defs: Column[] = [
      { type: "text", name: "code", label: en ? "Order code" : "Mã đơn", mono: true },
      { type: "text", name: "customer.name", label: en ? "Customer" : "Khách hàng" },
      { type: "money", name: "total", label: en ? "Total" : "Tổng", currency: "VND" },
    ];
    return tableColumns(defs, cellCtx).columns;
  }, [en, cellCtx]);

  const reset = () => {
    setShift("morning");
    setNote(initialNote);
    setSavedShift("morning");
    setSavedNote(initialNote);
    setNoteErr(null);
  };

  const saveHandover = () => {
    if (!note.trim()) {
      setNoteErr(en ? "Handover note is required." : "Vui lòng nhập nội dung bàn giao.");
      return;
    }
    setNoteErr(null);
    setSavedShift(shift);
    setSavedNote(note);
    toast({
      tone: "ok",
      title: en ? "Saved shift handover log" : "Đã lưu sổ bàn giao ca",
    });
  };

  const shiftStats: Stat[] = [
    {
      label: en ? "New orders in shift" : "Đơn mới trong ca",
      value: 2,
      format: "number",
      icon: "clipboard",
      color: "info",
    },
    {
      label: en ? "Low-stock items" : "Tồn kho sắp hết",
      value: 3,
      format: "number",
      icon: "cube",
      color: "warning",
    },
    {
      label: en ? "Today's revenue" : "Doanh thu hôm nay",
      value: 2850000,
      format: "money",
      currency: "VND",
      icon: "coins",
      color: "success",
    },
  ];

  return (
    <ShowcaseFrame onReset={reset}>
      <div className="space-y-4">
        <PageHeader
          title={en ? "Shift operations" : "Vận hành ca"}
          sub={
            en
              ? "Orders needing immediate attention and the handover log between shifts."
              : "Đơn cần xử lý ngay trong ca và sổ bàn giao giữa các ca trực."
          }
          actions={
            <Button
              kind="secondary"
              icon={<DuoIcon name="bell" className="size-[18px]" />}
              onClick={() =>
                toast({
                  tone: "info",
                  title: en ? "Reminder sent to the kitchen counter" : "Đã gửi nhắc nhở tới quầy bếp",
                })
              }
            >
              {en ? "Remind kitchen" : "Nhắc bếp nhận đơn"}
            </Button>
          }
        />

        <KpiGrid>
          {shiftStats.map((stat, idx) => (
            <Kpi
              key={idx}
              label={stat.label}
              value={formatStat(stat, lang)}
              icon={stat.icon ?? "activity"}
              hue={HUE[stat.color ?? "neutral"]}
            />
          ))}
        </KpiGrid>

        <Card
          title={en ? "Orders awaiting confirmation" : "Đơn chờ xác nhận"}
          sub={
            en
              ? "Shows only orders in Pending status within your resource scope."
              : "Chỉ hiện đơn ở trạng thái Chờ xử lý thuộc phạm vi của bạn."
          }
          divider
        >
          <DataTable
            mode="client"
            embedded
            mobile="cards"
            caption={en ? "Orders awaiting confirmation" : "Đơn chờ xác nhận"}
            columns={urgentCols}
            rows={urgentRows}
            rowKey={(r) => r._key}
            pageSizes={[10]}
            defaultState={{ pageSize: 10 }}
            rowActions={(row) => [
              {
                key: "view",
                label: text.view,
                onSelect: () =>
                  toast({
                    tone: "info",
                    title: en ? `Opens /admin/orders/${row._key}` : `Mở trang xem /admin/orders/${row._key}`,
                  }),
              },
            ]}
            rowActionsLabel={(r) => text.rowActions(String(r.code ?? r._key))}
          />
        </Card>

        <Card title={en ? "Shift handover log" : "Sổ bàn giao ca"} flush>
          <div className="space-y-4 px-5 py-5 max-sm:px-4 max-sm:py-4">
            <FormGrid>
              <div className="flex flex-col gap-1.5">
                <label htmlFor={shiftId} className="text-sm font-semibold text-ink">
                  {en ? "Shift" : "Ca trực"}
                </label>
                <SelectInput
                  id={shiftId}
                  value={shift}
                  onChange={(e) => setShift(e.target.value)}
                  options={[
                    { value: "morning", label: en ? "Morning shift" : "Ca sáng" },
                    { value: "evening", label: en ? "Evening shift" : "Ca tối" },
                  ]}
                />
              </div>
              <FormGrid.Full>
                <div className="flex flex-col gap-1.5">
                  <label htmlFor={noteId} className="text-sm font-semibold text-ink">
                    {en ? "Handover note" : "Nội dung bàn giao"}
                  </label>
                  <Textarea
                    id={noteId}
                    rows={3}
                    value={note}
                    onChange={(e) => {
                      setNote(e.target.value);
                      if (noteErr) setNoteErr(null);
                    }}
                    invalid={Boolean(noteErr)}
                    aria-describedby={noteErr ? noteErrId : undefined}
                  />
                  {noteErr && (
                    <p id={noteErrId} className="text-[13px] text-bad">
                      {noteErr}
                    </p>
                  )}
                </div>
              </FormGrid.Full>
            </FormGrid>
          </div>
          <SaveBar note={dirty ? text.formUnsaved : undefined}>
            <Button
              kind="secondary"
              disabled={!dirty}
              onClick={() => {
                setShift(savedShift);
                setNote(savedNote);
                setNoteErr(null);
              }}
            >
              {text.formCancel}
            </Button>
            <Button
              icon={<Check aria-hidden="true" className="size-[18px]" strokeWidth={2.2} />}
              onClick={saveHandover}
            >
              {en ? "Save handover" : "Lưu bàn giao"}
            </Button>
          </SaveBar>
        </Card>
      </div>
    </ShowcaseFrame>
  );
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

  if (kind === "action-restore") {
    return <TrashActionShowcase mode="restore" />;
  }

  if (kind === "action-force-delete") {
    return <TrashActionShowcase mode="force-delete" />;
  }

  if (kind === "action-custom") {
    return <CustomActionShowcase />;
  }

  if (kind === "custom-page") {
    return <CustomPageShowcase />;
  }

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
            <CardLink href={en ? "#options" : "#tuy-chon"}>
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
