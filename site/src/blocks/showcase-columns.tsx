"use client";
// Live interactive showcases for all 6 Table Columns (`renderer/src/nodes/columns`) and 2 Table Filters (`FilterBar`),
// driven by `schema/v1/fixtures/rows.shop-products.json` and `options.shop-categories.json`.
import {
  Button,
  DataTable,
  DateRangeInput,
  Dialog,
  FieldRow,
  FilterBar,
  PageTabs,
  SearchBox,
  SelectInput,
  Switch,
  TextInput,
  type Column as TableColumn,
  type FilterBarActiveItem,
  type MenuItem,
  type PageTabItem,
} from "@tino/ui";
import { ArrowDown, ArrowUp, Users } from "lucide-react";
import { useCallback, useId, useMemo, useState } from "react";
import { ApiError } from "../../../renderer/src/api/errors";
import { TextProvider } from "../../../renderer/src/i18n";
import { en as rendererEn } from "../../../renderer/src/i18n/en";
import { vi as rendererVi } from "../../../renderer/src/i18n/vi";
import { tableColumns } from "../../../renderer/src/nodes/columns";
import {
  encodeDateRangeFilterValue,
  formatDateRangeChip,
  formatFilterRuleChip,
  serializeFilterQuery,
  toFilterQuery,
} from "../../../renderer/src/pages/list/advanced-filter-query-utils";
import {
  buildSummaryTableFooter,
  summaryTableClassName,
} from "../../../renderer/src/pages/list/selection-summary-bar";
import { SentenceFilterBuilder } from "../../../renderer/src/pages/list/sentence-filter-builder";
import { DragHandle, ReorderLiveRegion } from "../../../renderer/src/reorder/drag-handle";
import { arrayMove, useReorderList } from "../../../renderer/src/reorder/use-reorder-list";
import type { Column, FilterFieldSpec, FilterQuery, FilterRule, Row, Scalar } from "../../../renderer/src/schema";
import categoriesFixture from "../../../schema/v1/fixtures/options.shop-categories.json";
import reorderablePageFixture from "../../../schema/v1/fixtures/page.shop-categories-reorderable.json";
import orderLinkPageFixture from "../../../schema/v1/fixtures/page.shop-orders-link-column.json";
import orderShortcutsFixture from "../../../schema/v1/fixtures/page.shop-orders-shortcuts.json";
import inlineEditPageFixture from "../../../schema/v1/fixtures/page.shop-products-inline-edit.json";
import orderLinkRowsFixture from "../../../schema/v1/fixtures/rows.shop-orders-links.json";
import orderSummariesRowsFixture from "../../../schema/v1/fixtures/rows.shop-orders-summaries.json";
import inlineEditRowsFixture from "../../../schema/v1/fixtures/rows.shop-products-inline-edit.json";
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

const REORDERABLE_TABLE_COLUMNS = reorderablePageFixture.table.columns as unknown as Column[];
const ORDER_LINK_COLUMNS = orderLinkPageFixture.table.columns as unknown as Column[];
const ORDER_LINK_ROWS: Row[] = (orderLinkRowsFixture.data as unknown as Row[]).map((row) => ({
  ...row,
  _urls: row._urls?.code ? { code: `/rust/admin?order=${row._key}` } : undefined,
}));
const INITIAL_CATEGORY_ROWS: Row[] = [
  { _key: "1", _can: { update: true, delete: true }, name: "Bánh kem", slug: "banh-kem" },
  { _key: "2", _can: { update: true, delete: true }, name: "Bánh mì", slug: "banh-mi" },
  { _key: "3", _can: { update: true, delete: true }, name: "Bánh ngọt", slug: "banh-ngot" },
  { _key: "4", _can: { update: true, delete: true }, name: "Đồ uống", slug: "do-uong" },
];
const REORDER_WRAPPER_CLASS =
  "[&_tr:has([data-reorder-dragging='true'])]:bg-brand-50 [&_tr:has([data-reorder-dragging='true'])]:ring-2 [&_tr:has([data-reorder-dragging='true'])]:ring-inset [&_tr:has([data-reorder-dragging='true'])]:ring-brand-ink [&_tr:has([data-reorder-drop='before'])]:shadow-[inset_0_2px_0_0_var(--color-brand)] [&_tr:has([data-reorder-drop='after'])]:shadow-[inset_0_-2px_0_0_var(--color-brand)]";

function ReorderableCategoriesShowcase({ en, text }: { en: boolean; text: typeof rendererVi }) {
  const cellCtx = useMemo(() => ({ locale: (en ? "en" : "vi") as "en" | "vi", timezone: "Asia/Ho_Chi_Minh", text }), [en, text]);
  const [rows, setRows] = useState<Row[]>(() => [...INITIAL_CATEGORY_ROWS]);
  const handleCommit = useCallback((from: number, to: number) => {
    setRows((prev) => arrayMove(prev, from, to));
  }, []);
  const keys = useMemo(() => rows.map((r) => r._key), [rows]);
  const labels = useMemo(() => rows.map((r) => String(r.name ?? r._key)), [rows]);
  const reorder = useReorderList({ keys, labels, text, onCommit: handleCommit });
  const displayRows = useMemo(() => reorder.displayOrder.map((idx) => rows[idx]!).filter(Boolean), [reorder.displayOrder, rows]);
  const committedIndexByKey = useMemo(() => new Map(rows.map((r, i) => [r._key, i])), [rows]);
  const displayIndexByKey = useMemo(() => new Map(displayRows.map((r, i) => [r._key, i])), [displayRows]);

  const baseCols = useMemo(
    () => tableColumns(REORDERABLE_TABLE_COLUMNS, cellCtx).columns.map((c) => ({ ...c, sortable: undefined })),
    [cellCtx],
  );
  const columns = useMemo<TableColumn<Row>[]>(() => {
    const handleCol: TableColumn<Row> = {
      key: "__reorder",
      header: <span className="sr-only">{text.reorderColumnLabel}</span>,
      width: "52px",
      align: "center",
      cardLabel: false,
      cell: (row) => {
        const displayIdx = displayIndexByKey.get(row._key) ?? 0;
        const committedIdx = committedIndexByKey.get(row._key) ?? 0;
        const dragging = reorder.isDraggingKey(row._key);
        const dropPos = reorder.dropPositionAt(displayIdx);
        return (
          <div
            ref={(el) => reorder.registerItemEl(row._key, el?.closest("tr") ?? el)}
            data-reorder-dragging={dragging ? "true" : undefined}
            data-reorder-drop={dropPos ?? undefined}
            className="inline-flex items-center justify-center"
          >
            <DragHandle {...reorder.getHandleProps(row._key, displayIdx, committedIdx)} />
          </div>
        );
      },
    };
    const [first, ...rest] = baseCols;
    if (!first) return [handleCol];
    const baseCell = first.cell;
    return [
      handleCol,
      { ...first, wrap: true, cell: (row) => <span className="text-[15px] font-semibold text-ink">{baseCell(row)}</span> },
      ...rest,
    ];
  }, [baseCols, committedIndexByKey, displayIndexByKey, reorder, text.reorderColumnLabel]);

  const rowActions = (row: Row): MenuItem[] => {
    const idx = committedIndexByKey.get(row._key) ?? 0;
    return [
      {
        key: "up",
        label: text.repeaterMoveUpShort,
        icon: <ArrowUp aria-hidden="true" className="size-4 shrink-0" strokeWidth={2} />,
        disabled: idx <= 0,
        onSelect: () => reorder.moveByButton(idx, -1),
      },
      {
        key: "down",
        label: text.repeaterMoveDownShort,
        icon: <ArrowDown aria-hidden="true" className="size-4 shrink-0" strokeWidth={2} />,
        disabled: idx >= rows.length - 1,
        onSelect: () => reorder.moveByButton(idx, 1),
      },
    ];
  };

  return (
    <ShowcaseFrame
      valuePreview={{ keys: rows.map((r) => r._key) }}
      onReset={() => setRows([...INITIAL_CATEGORY_ROWS])}
    >
      <div className={REORDER_WRAPPER_CLASS}>
        <DataTable
          caption={en ? "Categories" : reorderablePageFixture.page.title}
          mode="client"
          mobile="cards"
          columns={columns}
          rows={displayRows}
          rowKey={(r) => r._key}
          pageSizes={[10]}
          defaultState={{ pageSize: 10 }}
          rowActions={rowActions}
        />
      </div>
      <ReorderLiveRegion message={reorder.announcement} />
    </ShowcaseFrame>
  );
}

const INITIAL_INLINE_EDIT_ROWS: Row[] = (inlineEditRowsFixture.data as unknown as Row[]).map((row) => ({
  ...row,
  _can: {
    ...row._can,
    editable_columns: row._can.editable_columns ? [...row._can.editable_columns] : undefined,
  },
}));
const INLINE_EDIT_COLUMNS = inlineEditPageFixture.table.columns as unknown as Column[];

function InlineEditShowcase({ en, text }: { en: boolean; text: typeof rendererVi }) {
  const [rows, setRows] = useState<Row[]>(() => INITIAL_INLINE_EDIT_ROWS.map((r) => ({ ...r })));
  const [lastPatch, setLastPatch] = useState<{ key: string; column: string; value: Scalar } | null>(null);

  const handleSave = useCallback(
    ({ row, column, value }: { row: Row; column: string; value: Scalar }) => {
      if (column === "name") {
        const str = typeof value === "string" ? value.trim() : "";
        if (!str) {
          throw new ApiError("validation", {
            status: 422,
            fieldErrors: { name: [en ? "Product name is required." : "Vui lòng nhập Tên sản phẩm."] },
          });
        }
      }
      if (column === "price") {
        if (typeof value !== "number" || !Number.isInteger(value) || value < 0) {
          throw new ApiError("validation", {
            status: 422,
            fieldErrors: {
              price: [en ? "Price must be at least 0." : "Giá bán phải lớn hơn hoặc bằng 0."],
            },
          });
        }
      }
      if (column === "stock") {
        if (value !== null && (typeof value !== "number" || value < 0)) {
          throw new ApiError("validation", {
            status: 422,
            fieldErrors: {
              stock: [en ? "Stock must be at least 0." : "Tồn kho phải lớn hơn hoặc bằng 0."],
            },
          });
        }
      }
      setLastPatch({ key: row._key, column, value });
      setRows((prev) => prev.map((item) => (item._key === row._key ? { ...item, [column]: value } : item)));
    },
    [en],
  );

  const schemaCols = useMemo<Column[]>(() => {
    if (!en) return INLINE_EDIT_COLUMNS;
    return INLINE_EDIT_COLUMNS.map((col) => {
      if (col.name === "name") return { ...col, label: "Product" };
      if (col.name === "price") return { ...col, label: "Price" };
      if (col.name === "stock" && col.type === "number") return { ...col, label: "Stock", suffix: "pcs" };
      if (col.name === "status" && col.type === "badge") {
        const opts = col.options.map((o) => ({
          ...o,
          label: o.value === "new" ? "Pending" : "Paid",
        })) as typeof col.options;
        return {
          ...col,
          label: "Status",
          options: opts,
          editable: col.editable
            ? {
                ...col.editable,
                options: opts.map((o) => ({ value: o.value, label: o.label })) as NonNullable<
                  typeof col.editable
                >["options"],
              }
            : undefined,
        };
      }
      return col;
    });
  }, [en]);

  const cellCtx = useMemo(
    () => ({
      locale: (en ? "en" : "vi") as "en" | "vi",
      timezone: "Asia/Ho_Chi_Minh",
      text,
      onInlineCellSave: handleSave,
    }),
    [en, text, handleSave],
  );

  const columns = useMemo(() => tableColumns(schemaCols, cellCtx).columns, [schemaCols, cellCtx]);

  return (
    <ShowcaseFrame
      valuePreview={
        lastPatch
          ? {
              endpoint: `PATCH /admin/_records/products/${lastPatch.key}/_cell`,
              body: { column: lastPatch.column, value: lastPatch.value },
            }
          : {
              rows: rows.map((r) => ({
                _key: r._key,
                price: r.price,
                stock: r.stock,
                status: r.status,
                editable_columns: r._can.editable_columns ?? null,
              })),
            }
      }
      onReset={() => {
        setRows(INITIAL_INLINE_EDIT_ROWS.map((r) => ({ ...r })));
        setLastPatch(null);
      }}
    >
      <DataTable
        caption={en ? "Products with inline cell editing" : "Sản phẩm hỗ trợ sửa nhanh trong ô"}
        mode="client"
        mobile="cards"
        columns={columns}
        rows={rows}
        rowKey={(r) => r._key}
        pageSizes={[10]}
        defaultState={{ pageSize: 10 }}
      />
    </ShowcaseFrame>
  );
}

interface DemoSavedShortcut {
  id: string;
  name: { vi: string; en: string };
  isShared: boolean;
  tab: string;
  q: string;
  minTotal?: number;
}

const SHORTCUTS_DEMO_ORDERS: Row[] = [
  {
    _key: "10482",
    _can: { view: true, update: true, delete: false },
    code: "10482",
    "customer.name": "Lan Nguyễn",
    total: 515000,
    status: "new",
    placed_at: "2026-12-22T07:26:00+07:00",
  },
  {
    _key: "10481",
    _can: { view: true, update: true, delete: false },
    code: "10481",
    "customer.name": "Hoàng Tú",
    total: 390000,
    status: "paid",
    placed_at: "2026-12-22T03:43:00+07:00",
  },
  {
    _key: "10480",
    _can: { view: true, update: true, delete: false },
    code: "10480",
    "customer.name": "Mai Khanh",
    total: 268000,
    status: "ship",
    placed_at: "2026-12-22T00:00:00+07:00",
  },
  {
    _key: "10479",
    _can: { view: true, update: true, delete: false },
    code: "10479",
    "customer.name": "Phương Thảo",
    total: 150000,
    status: "new",
    placed_at: "2026-12-21T19:26:00+07:00",
  },
  {
    _key: "10475",
    _can: { view: true, update: true, delete: false },
    code: "10475",
    "customer.name": "Hoàng Gia Huy",
    total: 540000,
    status: "ship",
    placed_at: "2026-12-21T03:43:00+07:00",
  },
  {
    _key: "10470",
    _can: { view: true, update: false, delete: false },
    code: "10470",
    "customer.name": "Đặng Thu Hương",
    total: 180000,
    status: "cancel",
    placed_at: "2026-12-20T16:10:00+07:00",
  },
];

const INITIAL_DEMO_SHORTCUTS: DemoSavedShortcut[] = [
  {
    id: "1",
    name: { vi: "Đơn lớn từ 500k", en: "Large orders ≥ 500k" },
    isShared: true,
    tab: "all",
    q: "",
    minTotal: 500000,
  },
];

function ShortcutsShowcase({ en, text }: { en: boolean; text: typeof rendererVi }) {
  const nameInputId = useId();
  const [activeKey, setActiveKey] = useState("tab:all");
  const [tab, setTab] = useState("all");
  const [q, setQ] = useState("");
  const [minTotal, setMinTotal] = useState<number | undefined>(undefined);
  const [savedList, setSavedList] = useState<DemoSavedShortcut[]>(() => [...INITIAL_DEMO_SHORTCUTS]);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [draftName, setDraftName] = useState("");
  const [draftShared, setDraftShared] = useState(false);

  const schemaCols = useMemo<Column[]>(() => {
    const raw = orderShortcutsFixture.table.columns as unknown as Column[];
    if (!en) return raw;
    return raw.map((col) => {
      if (col.name === "code") return { ...col, label: "Order" };
      if (col.name === "customer.name") return { ...col, label: "Customer" };
      if (col.name === "total") return { ...col, label: "Total" };
      if (col.name === "placed_at") return { ...col, label: "Placed at" };
      if (col.name === "status" && col.type === "badge") {
        const opts = col.options.map((o) => ({
          ...o,
          label:
            o.value === "new"
              ? "Pending"
              : o.value === "ship"
                ? "Shipping"
                : o.value === "paid"
                  ? "Paid"
                  : "Cancelled",
        })) as typeof col.options;
        return { ...col, label: "Status", options: opts };
      }
      return col;
    });
  }, [en]);

  const cellCtx = useMemo(
    () => ({ locale: (en ? "en" : "vi") as "en" | "vi", timezone: "Asia/Ho_Chi_Minh", text }),
    [en, text],
  );
  const columns = useMemo(() => tableColumns(schemaCols, cellCtx).columns, [schemaCols, cellCtx]);

  const counts = useMemo(
    () => ({
      all: SHORTCUTS_DEMO_ORDERS.length,
      pending: SHORTCUTS_DEMO_ORDERS.filter((r) => r.status === "new").length,
      shipping: SHORTCUTS_DEMO_ORDERS.filter((r) => r.status === "ship").length,
    }),
    [],
  );

  const activeSaved = activeKey.startsWith("view:")
    ? savedList.find((v) => `view:${v.id}` === activeKey)
    : undefined;

  const isDirty = activeSaved
    ? activeSaved.q !== q.trim() || activeSaved.tab !== tab || activeSaved.minTotal !== minTotal
    : q.trim() !== "" || minTotal !== undefined;

  const tabItems = useMemo<Array<PageTabItem<string>>>(
    () => [
      { value: "tab:all", label: en ? "All" : "Tất cả", count: counts.all },
      { value: "tab:pending", label: en ? "Pending" : "Chờ xử lý", count: counts.pending },
      { value: "tab:shipping", label: en ? "Shipping" : "Đang giao", count: counts.shipping },
      { value: "tab:cancelled", label: en ? "Cancelled" : "Đã huỷ" },
      ...savedList.map((item) => ({
        value: `view:${item.id}`,
        label: en ? item.name.en : item.name.vi,
        icon: item.isShared ? <Users className="size-3.5 text-ink-3" strokeWidth={2} /> : undefined,
      })),
    ],
    [counts, en, savedList],
  );

  const filteredRows = useMemo(() => {
    const foldedQ = foldVietnamese(q.trim());
    return SHORTCUTS_DEMO_ORDERS.filter((row) => {
      if (tab === "pending" && row.status !== "new") return false;
      if (tab === "shipping" && row.status !== "ship") return false;
      if (tab === "cancelled" && row.status !== "cancel") return false;
      if (minTotal !== undefined && Number(row.total ?? 0) < minTotal) return false;
      if (foldedQ) {
        const hay = `${String(row.code ?? "")} ${String(row["customer.name"] ?? "")}`;
        if (!foldVietnamese(hay).includes(foldedQ)) return false;
      }
      return true;
    });
  }, [minTotal, q, tab]);

  const selectShortcutOrTab = (nextKey: string) => {
    setActiveKey(nextKey);
    if (nextKey.startsWith("tab:")) {
      const slug = nextKey.slice(4);
      setTab(slug);
      if (activeSaved) {
        setQ("");
        setMinTotal(undefined);
      }
      return;
    }
    const viewId = nextKey.slice(5);
    const found = savedList.find((v) => v.id === viewId);
    if (found) {
      setTab(found.tab);
      setQ(found.q);
      setMinTotal(found.minTotal);
    }
  };

  const resetAll = () => {
    setActiveKey("tab:all");
    setTab("all");
    setQ("");
    setMinTotal(undefined);
    setSavedList([...INITIAL_DEMO_SHORTCUTS]);
    setDialogOpen(false);
    setDraftName("");
    setDraftShared(false);
  };

  return (
    <ShowcaseFrame
      valuePreview={{
        tab,
        view: activeSaved?.id,
        q: q.trim() || undefined,
        rules: minTotal !== undefined ? { match: "all", rules: [{ field: "total", op: "gte", value: minTotal }] } : undefined,
      }}
      onReset={resetAll}
    >
      <div className="space-y-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <SearchBox
            variant="filter"
            value={q}
            onChange={setQ}
            placeholder={en ? "Type to filter & reveal + Save shortcut…" : "Gõ tìm khách hoặc mã đơn để hiện + Lưu lối tắt…"}
            className="min-w-0 flex-[0_1_360px]"
          />
        </div>
        <PageTabs
          label={text.shortcutsLabel}
          value={activeKey}
          onChange={selectShortcutOrTab}
          tabs={tabItems}
          className="mb-0!"
          trailing={
            isDirty ? (
              <Button
                kind="ghost"
                size="sm"
                className="text-brand-ink"
                onClick={() => {
                  setDraftName("");
                  setDraftShared(false);
                  setDialogOpen(true);
                }}
              >
                {text.shortcutsSaveNew}
              </Button>
            ) : undefined
          }
        />
        <DataTable
          caption={en ? "Orders" : "Đơn hàng"}
          mode="client"
          mobile="cards"
          columns={columns}
          rows={filteredRows}
          rowKey={(r) => r._key}
          pageSizes={[10]}
          defaultState={{ pageSize: 10 }}
          filtered={Boolean(q.trim()) || minTotal !== undefined}
          onClearFilters={() => {
            setQ("");
            setMinTotal(undefined);
            setActiveKey(`tab:${tab}`);
          }}
        />
      </div>
      <Dialog
        open={dialogOpen}
        onClose={() => setDialogOpen(false)}
        closeOnBackdrop={false}
        title={text.shortcutsSave}
        footer={
          <>
            <Button kind="secondary" onClick={() => setDialogOpen(false)}>
              {text.formCancel}
            </Button>
            <Button
              kind="primary"
              disabled={!draftName.trim()}
              onClick={() => {
                const clean = draftName.trim();
                if (!clean) return;
                const nextId = String(savedList.length + 1);
                const created: DemoSavedShortcut = {
                  id: nextId,
                  name: { vi: clean, en: clean },
                  isShared: draftShared,
                  tab,
                  q: q.trim(),
                  minTotal,
                };
                setSavedList((prev) => [...prev, created]);
                setActiveKey(`view:${nextId}`);
                setDialogOpen(false);
              }}
            >
              {text.formSave}
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <div className="flex min-w-0 flex-col gap-1.5">
            <label htmlFor={nameInputId} className="block text-sm font-semibold text-ink">
              {text.shortcutsNameField}
            </label>
            <TextInput
              id={nameInputId}
              value={draftName}
              maxLength={60}
              placeholder={text.shortcutsNamePlaceholder}
              onChange={(e) => setDraftName(e.target.value)}
            />
          </div>
          <FieldRow
            label={text.shortcutsShareWithTeam}
            hint={text.shortcutsSharedHint}
            className="border-t-0! py-1!"
          >
            {({ id, describedBy }) => (
              <Switch id={id} checked={draftShared} onChange={setDraftShared} aria-describedby={describedBy} />
            )}
          </FieldRow>
        </div>
      </Dialog>
    </ShowcaseFrame>
  );
}

const SUMMARIES_DEMO_ORDERS: Row[] = SHORTCUTS_DEMO_ORDERS.map((row, idx) => ({
  ...row,
  items_count: idx === 0 ? 5 : idx === 1 ? 3 : idx === 2 ? 2 : idx === 3 ? 1 : idx === 4 ? 4 : 2,
}));

function TableSummariesShowcase({ en, text }: { en: boolean; text: typeof rendererVi }) {
  const locale = (en ? "en" : "vi") as "en" | "vi";
  const [selected, setSelected] = useState<Set<string>>(() => new Set(["10482", "10481"]));

  const schemaCols = useMemo<Column[]>(
    () => [
      { type: "text", name: "code", label: en ? "Order" : "Mã đơn", mono: true, sortable: true },
      { type: "text", name: "customer.name", label: en ? "Customer" : "Khách hàng" },
      {
        type: "badge",
        name: "status",
        label: en ? "Status" : "Trạng thái",
        options: [
          { value: "new", label: en ? "Pending" : "Chờ xử lý", color: "warning" },
          { value: "ship", label: en ? "Shipping" : "Đang giao", color: "info" },
          { value: "paid", label: en ? "Paid" : "Đã thanh toán", color: "success" },
          { value: "cancel", label: en ? "Cancelled" : "Đã huỷ", color: "danger" },
        ],
      },
      {
        type: "number",
        name: "items_count",
        label: en ? "Items" : "Số món",
        suffix: en ? "items" : "món",
        sortable: true,
        summaries: ["sum", "avg"],
      },
      {
        type: "money",
        name: "total",
        label: en ? "Total" : "Tổng tiền",
        currency: "VND",
        decimals: 0,
        sortable: true,
        summaries: ["sum", "avg"],
      },
    ],
    [en],
  );

  const cellCtx = useMemo(() => ({ locale, timezone: "Asia/Ho_Chi_Minh", text }), [locale, text]);
  const columns = useMemo(() => tableColumns(schemaCols, cellCtx).columns, [schemaCols, cellCtx]);
  const serverSummaries = orderSummariesRowsFixture.summaries;

  return (
    <ShowcaseFrame
      valuePreview={
        selected.size > 0
          ? {
              mode: "client-selected",
              selectedKeys: [...selected],
            }
          : {
              mode: "server-filtered",
              total: orderSummariesRowsFixture.total,
              summaries: serverSummaries,
            }
      }
      onReset={() => setSelected(new Set(["10482", "10481"]))}
    >
      <DataTable
        className={summaryTableClassName({
          hasBulk: false,
          hasSummaries: true,
          selectedCount: selected.size,
        })}
        caption={en ? "Orders with selection summary bar" : "Đơn hàng có thanh tổng theo lựa chọn"}
        mode="client"
        mobile="cards"
        columns={columns}
        rows={SUMMARIES_DEMO_ORDERS}
        rowKey={(r) => r._key}
        pageSizes={[10]}
        defaultState={{ pageSize: 10 }}
        selection={{
          selected,
          onChange: setSelected,
        }}
        footer={buildSummaryTableFooter({
          columns: schemaCols,
          summaries: serverSummaries,
          total: orderSummariesRowsFixture.total,
          rows: SUMMARIES_DEMO_ORDERS,
          selected,
          noun: en ? "orders" : "đơn hàng",
          locale,
          text,
          onClearSelection: () => setSelected(new Set()),
        })}
      />
    </ShowcaseFrame>
  );
}

export function ColumnAndFilterShowcase({ kind }: { kind: DocShowcaseKind }) {
  const { lang } = useSiteEnv();
  const en = lang === "en";
  const text = en ? rendererEn : rendererVi;
  const cellCtx = useMemo(() => ({ locale: lang, timezone: "Asia/Ho_Chi_Minh", text }), [lang, text]);

  const [statusChip, setStatusChip] = useState("");
  const [catFilter, setCatFilter] = useState("");
  const [ternaryVal, setTernaryVal] = useState("");
  const [searchQ, setSearchQ] = useState("");
  const [dateRange, setDateRange] = useState<{ from: string; to: string }>({
    from: "2026-12-14",
    to: "2026-12-15",
  });
  const [datePreset, setDatePreset] = useState("custom");
  const [advQuery, setAdvQuery] = useState<FilterQuery | undefined>(() => ({
    match: "all",
    rules: [
      { field: "price", op: "gte", value: 45000 },
      { field: "status", op: "neq", value: "new" },
    ],
  }));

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
  const linkedOrderColumns = useMemo(() => {
    const localized: Column[] = ORDER_LINK_COLUMNS.map((col) => {
      if (!en) return col;
      if (col.name === "code") return { ...col, label: "Order code" };
      if (col.name === "customer.name") return { ...col, label: "Customer" };
      if (col.name === "status" && col.type === "badge") {
        return {
          ...col,
          label: "Status",
          options: col.options.map((opt) => ({
            ...opt,
            label: opt.value === "new" ? "Pending" : opt.value === "done" ? "Completed" : opt.label,
          })) as typeof col.options,
        };
      }
      if (col.name === "total") return { ...col, label: "Total" };
      return col;
    });
    return tableColumns(localized, cellCtx).columns;
  }, [en, cellCtx]);

  if (kind === "table-reorderable") {
    return <ReorderableCategoriesShowcase en={en} text={text} />;
  }

  if (kind === "table-inline-edit") {
    return <InlineEditShowcase en={en} text={text} />;
  }

  if (kind === "table-shortcuts") {
    return <ShortcutsShowcase en={en} text={text} />;
  }

  if (kind === "table-summaries") {
    return <TableSummariesShowcase en={en} text={text} />;
  }

  if (kind === "column-text") {
    return (
      <ShowcaseFrame>
        <div className="space-y-4">
          <DataTable
            caption={en ? "Sample products" : "Dữ liệu sản phẩm mẫu"}
            mode="client"
            mobile="cards"
            columns={columns}
            rows={ENRICHED_ROWS}
            rowKey={(r) => r._key}
            pageSizes={[10]}
            defaultState={{ pageSize: 10 }}
          />
          <DataTable
            title={en ? "TextColumn with link" : "Cột chữ có liên kết"}
            caption={en ? "Orders with link column" : "Đơn hàng có cột liên kết"}
            mode="client"
            mobile="cards"
            columns={linkedOrderColumns}
            rows={ORDER_LINK_ROWS}
            rowKey={(r) => r._key}
            pageSizes={[10]}
            defaultState={{ pageSize: 10 }}
          />
        </div>
      </ShowcaseFrame>
    );
  }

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

  if (kind === "filter-date-range") {
    const label = en ? "Available date" : "Ngày mở bán";
    const encoded = encodeDateRangeFilterValue(dateRange.from, dateRange.to);
    const chip = formatDateRangeChip(label, encoded, lang, text);
    const filtered = ENRICHED_ROWS.filter((r) => {
      const d = String(r.available_on ?? "");
      if (dateRange.from && d < dateRange.from) return false;
      if (dateRange.to && d > dateRange.to) return false;
      return true;
    });
    const active: FilterBarActiveItem[] = chip
      ? [{ key: "available_on", label: chip, onRemove: () => { setDateRange({ from: "", to: "" }); setDatePreset(""); } }]
      : [];

    return (
      <ShowcaseFrame
        valuePreview={{ "filter[available_on]": encoded || undefined }}
        onReset={() => {
          setDateRange({ from: "2026-12-14", to: "2026-12-15" });
          setDatePreset("custom");
        }}
      >
        <div className="space-y-3">
          <FilterBar
            label={en ? "Date range filter" : "Bộ lọc khoảng ngày"}
            active={{
              items: active,
              onClear: () => {
                setDateRange({ from: "", to: "" });
                setDatePreset("");
              },
            }}
          >
            <SelectInput
              variant="filter"
              aria-label={text.filterDatePresetLabel(label)}
              value={datePreset}
              options={[
                { value: "", label: text.filterAllOf(label) },
                { value: "today", label: text.filterPresetToday },
                { value: "7d", label: text.filterPreset7Days },
                { value: "month", label: text.filterPresetThisMonth },
                ...(datePreset === "custom" ? [{ value: "custom", label: text.filterPresetCustom(label), disabled: true }] : []),
              ]}
              onChange={(e) => {
                const v = e.target.value;
                setDatePreset(v);
                if (!v) setDateRange({ from: "", to: "" });
                else if (v === "today") setDateRange({ from: "2026-12-14", to: "2026-12-14" });
                else if (v === "7d") setDateRange({ from: "2026-12-14", to: "2026-12-20" });
                else if (v === "month") setDateRange({ from: "2026-12-01", to: "2026-12-31" });
              }}
              className="md:w-auto md:min-w-[148px]"
            />
            <DateRangeInput
              variant="filter"
              label={label}
              from={dateRange.from}
              to={dateRange.to}
              onChange={(next) => {
                setDateRange(next);
                setDatePreset(next.from || next.to ? "custom" : "");
              }}
            />
          </FilterBar>
          <DataTable
            caption={en ? "Products" : "Sản phẩm"}
            mode="client"
            mobile="cards"
            columns={columns}
            rows={filtered}
            rowKey={(r) => r._key}
            pageSizes={[10]}
            defaultState={{ pageSize: 10 }}
            filtered={Boolean(encoded)}
          />
        </div>
      </ShowcaseFrame>
    );
  }

  if (kind === "filter-advanced") {
    const advFields: FilterFieldSpec[] = [
      { name: "name", label: en ? "Product" : "Sản phẩm", kind: "text" },
      { name: "price", label: en ? "Price" : "Giá", kind: "money", currency: "VND" },
      { name: "stock", label: en ? "Stock" : "Tồn kho", kind: "number" },
      {
        name: "status",
        label: en ? "Status" : "Trạng thái",
        kind: "select",
        options: [
          { value: "new", label: en ? "Pending" : "Chờ xử lý" },
          { value: "ship", label: en ? "Shipping" : "Đang giao" },
          { value: "paid", label: en ? "Paid" : "Đã thanh toán" },
        ],
      },
      { name: "visible", label: en ? "Visible" : "Hiện", kind: "boolean" },
    ];
    const advMap = new Map(advFields.map((f) => [f.name, f]));
    const evalRule = (row: Row, rule: FilterRule): boolean => {
      const raw = row[rule.field];
      const empty = raw === null || raw === undefined || String(raw) === "";
      if (rule.op === "is_empty") return empty;
      if (rule.op === "is_not_empty") return !empty;
      if (empty) return false;
      const spec = advMap.get(rule.field);
      if (spec?.kind === "money" || spec?.kind === "number") {
        const n = Number(raw);
        const v1 = Number(rule.value);
        if (rule.op === "eq") return n === v1;
        if (rule.op === "neq") return n !== v1;
        if (rule.op === "gte") return n >= v1;
        if (rule.op === "lte") return n <= v1;
        if (rule.op === "gt") return n > v1;
        if (rule.op === "lt") return n < v1;
        if (rule.op === "between") return n >= v1 && n <= Number(rule.value_to);
      }
      if (spec?.kind === "boolean") {
        return Boolean(raw) === Boolean(rule.value);
      }
      const s = String(raw);
      const target = String(rule.value ?? "");
      if (rule.op === "contains") return foldVietnamese(s).includes(foldVietnamese(target));
      if (rule.op === "neq") return s !== target;
      return s === target;
    };

    const rules = advQuery?.rules ?? [];
    const filtered = ENRICHED_ROWS.filter((row) => {
      if (!advQuery || rules.length === 0) return true;
      return advQuery.match === "any" ? rules.some((r) => evalRule(row, r)) : rules.every((r) => evalRule(row, r));
    });
    const active: FilterBarActiveItem[] = rules.map((r, idx) => ({
      key: `rule_${idx}`,
      label: formatFilterRuleChip(r, advMap.get(r.field), lang, text, advQuery?.match === "any" && idx > 0),
      onRemove: () => {
        const next = rules.filter((_, i) => i !== idx);
        setAdvQuery(advQuery ? toFilterQuery(advQuery.match, next) : undefined);
      },
    }));

    return (
      <ShowcaseFrame
        valuePreview={{ rules: advQuery }}
        onReset={() =>
          setAdvQuery({
            match: "all",
            rules: [
              { field: "price", op: "gte", value: 45000 },
              { field: "status", op: "neq", value: "new" },
            ],
          })
        }
      >
        <TextProvider locale={lang}>
          <div className="space-y-3">
            <FilterBar
              label={en ? "Sentence advanced filters" : "Câu điều kiện nâng cao"}
              collapseSelects
              collapsedCount={rules.length}
              active={{ items: active, onClear: () => setAdvQuery(undefined) }}
            >
              <SentenceFilterBuilder
                key={serializeFilterQuery(advQuery) ?? "empty"}
                resourceLabel={en ? "Products" : "Sản phẩm"}
                locale={lang}
                fields={advFields}
                committed={advQuery}
                onApply={setAdvQuery}
              />
            </FilterBar>
            <DataTable
              caption={en ? "Products" : "Sản phẩm"}
              mode="client"
              mobile="cards"
              columns={columns}
              rows={filtered}
              rowKey={(r) => r._key}
              pageSizes={[10]}
              defaultState={{ pageSize: 10 }}
              filtered={rules.length > 0}
            />
          </div>
        </TextProvider>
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
