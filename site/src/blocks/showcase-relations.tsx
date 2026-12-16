"use client";
// Live interactive showcase for `RelationManager` (`has_many` and `belongs_to_many`):
// Switches between Customer → Orders (`has_many` with modal create) and Product → Tags (`belongs_to_many` with
// attach/detach), using tino-ui Card, PageTabs, DataTable, Dialog, and Combobox directly.
import {
  Button,
  Card,
  Combobox,
  DataTable,
  Dialog,
  EmptyState,
  PageTabs,
  TextInput,
  pageTabPanelProps,
  useToast,
  type MenuItem,
} from "@tino/ui";
import { Link2, Plus, Unlink } from "lucide-react";
import { useId, useMemo, useState, type FormEvent } from "react";
import { en as rendererEn } from "../../../renderer/src/i18n/en";
import { vi as rendererVi } from "../../../renderer/src/i18n/vi";
import { tableColumns } from "../../../renderer/src/nodes/columns";
import type { Column, Row } from "../../../renderer/src/schema";
import tagsEmptyFixture from "../../../schema/v1/fixtures/page.shop-products-view-tags-empty-action.json";
import { useSiteEnv } from "../env";
import { ShowcaseFrame } from "./showcase-frame";

type Mode = "has_many" | "belongs_to_many" | "empty_action";

const TAGS_EMPTY_STATE = tagsEmptyFixture.relations[0]!.table.empty_state!;

const INITIAL_ORDERS: Row[] = [
  {
    _key: "101",
    _can: { view: true, update: true, delete: true },
    code: "DH-10482",
    total: 450000,
    status: "paid",
    placed_at: "2026-12-14T02:30:00Z",
  },
  {
    _key: "102",
    _can: { view: true, update: true, delete: true },
    code: "DH-10485",
    total: 220000,
    status: "new",
    placed_at: "2026-12-15T03:00:00Z",
  },
];

const INITIAL_TAGS: Row[] = [
  { _key: "1", _can: { view: true, update: false, delete: false }, name: "Bán chạy", slug: "ban-chay" },
  { _key: "2", _can: { view: true, update: false, delete: false }, name: "Ít ngọt", slug: "it-ngot" },
];

const ALL_TAGS = [
  { value: "1", label: "Bán chạy", slug: "ban-chay" },
  { value: "2", label: "Ít ngọt", slug: "it-ngot" },
  { value: "3", label: "Sinh nhật", slug: "sinh-nhat" },
  { value: "4", label: "Giao nhanh", slug: "giao-nhanh" },
  { value: "5", label: "Theo mùa", slug: "theo-mua" },
];

export function RelationManagerShowcase() {
  const { lang } = useSiteEnv();
  const en = lang === "en";
  const text = en ? rendererEn : rendererVi;
  const toast = useToast();
  const tabsId = useId();
  const codeId = useId();
  const totalId = useId();
  const attachId = useId();
  const cellCtx = useMemo(() => ({ locale: lang, timezone: "Asia/Ho_Chi_Minh", text }), [lang, text]);

  const [mode, setMode] = useState<Mode>("has_many");
  const [orders, setOrders] = useState<Row[]>(INITIAL_ORDERS);
  const [tags, setTags] = useState<Row[]>(INITIAL_TAGS);
  const [createOpen, setCreateOpen] = useState(false);
  const [attachOpen, setAttachOpen] = useState(false);
  const [newCode, setNewCode] = useState("DH-10490");
  const [newTotal, setNewTotal] = useState("390000");
  const [pickedTag, setPickedTag] = useState<string | null>(null);

  const orderSchemaCols: Column[] = useMemo(
    () => [
      { type: "text", name: "code", label: en ? "Order code" : "Mã đơn", mono: true, searchable: true, sortable: true },
      { type: "money", name: "total", label: en ? "Total" : "Tổng", currency: "VND", sortable: true },
      {
        type: "badge",
        name: "status",
        label: en ? "Status" : "Trạng thái",
        options: [
          { value: "new", label: en ? "Pending" : "Chờ xử lý", color: "warning" },
          { value: "paid", label: en ? "Paid" : "Đã thanh toán", color: "success" },
        ],
      },
      { type: "date", name: "placed_at", label: en ? "Placed at" : "Đặt lúc", format: "datetime", sortable: true },
    ],
    [en],
  );

  const tagSchemaCols: Column[] = useMemo(
    () => [
      { type: "text", name: "name", label: en ? "Tag name" : "Tên nhãn", searchable: true, sortable: true },
      { type: "text", name: "slug", label: en ? "Slug" : "Định danh", mono: true },
    ],
    [en],
  );

  const orderCols = useMemo(() => tableColumns(orderSchemaCols, cellCtx).columns, [orderSchemaCols, cellCtx]);
  const tagCols = useMemo(() => tableColumns(tagSchemaCols, cellCtx).columns, [tagSchemaCols, cellCtx]);

  const availableTags = useMemo(() => {
    const used = new Set(tags.map((r) => r._key));
    return ALL_TAGS.filter((t) => !used.has(t.value)).map((t) => ({ value: t.value, label: t.label }));
  }, [tags]);

  const handleCreateOrder = (e: FormEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const trimmed = newCode.trim();
    if (!trimmed) return;
    const total = Number.parseInt(newTotal.replace(/[^0-9]/g, ""), 10) || 0;
    const nextKey = String(100 + orders.length + 1);
    setOrders((prev) => [
      {
        _key: nextKey,
        _can: { view: true, update: true, delete: true },
        code: trimmed,
        total,
        status: "new",
        placed_at: "2026-12-15T09:00:00Z",
      },
      ...prev,
    ]);
    setCreateOpen(false);
    setNewCode(`DH-${10491 + orders.length}`);
    toast({ tone: "ok", title: en ? "Order created" : "Đã tạo đơn hàng" });
  };

  const handleAttachTag = (e: FormEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (!pickedTag) return;
    const match = ALL_TAGS.find((t) => t.value === pickedTag);
    if (!match) return;
    setTags((prev) => [
      ...prev,
      { _key: match.value, _can: { view: true, update: false, delete: false }, name: match.label, slug: match.slug },
    ]);
    setPickedTag(null);
    setAttachOpen(false);
    toast({ tone: "ok", title: en ? "Tag attached" : "Đã thêm nhãn" });
  };

  const tagActions = (row: Row): MenuItem[] => [
    {
      key: "detach",
      label: en ? "Detach" : "Gỡ",
      icon: <Unlink className="size-4" strokeWidth={2} />,
      tone: "danger",
      onSelect: () => {
        setTags((prev) => prev.filter((item) => item._key !== row._key));
        toast({ tone: "ok", title: en ? "Tag detached" : "Đã gỡ nhãn" });
      },
    },
  ];

  const previewState =
    mode === "has_many"
      ? { relation: "orders", kind: "has_many", total: orders.length, rows: orders.map((r) => r.code) }
      : mode === "belongs_to_many"
        ? { relation: "tags", kind: "belongs_to_many", total: tags.length, rows: tags.map((r) => r.name) }
        : {
            relation: "tags",
            kind: "belongs_to_many",
            total: 0,
            empty_state: TAGS_EMPTY_STATE,
          };

  const tagsEmptyView = (
    <EmptyState
      icon="tag"
      title={en ? "Product has no tags yet" : TAGS_EMPTY_STATE.title}
      text={en ? "Attach tags to filter products faster." : TAGS_EMPTY_STATE.description}
      action={
        <Button kind="primary" href="/rust/admin?tags=1">
          {en ? "View tags list" : TAGS_EMPTY_STATE.action.label}
        </Button>
      }
    />
  );

  const handleReset = () => {
    setMode("has_many");
    setOrders(INITIAL_ORDERS);
    setTags(INITIAL_TAGS);
    setCreateOpen(false);
    setAttachOpen(false);
    setPickedTag(null);
  };

  return (
    <ShowcaseFrame valuePreview={previewState} onReset={handleReset}>
      <div className="space-y-4">
        <PageTabs
          label={en ? "Related records" : "Bản ghi liên quan"}
          idPrefix={tabsId}
          value={mode}
          onChange={setMode}
          tabs={[
            { value: "has_many", label: en ? "Customer orders" : "Đơn hàng của khách", count: orders.length },
            { value: "belongs_to_many", label: en ? "Product tags" : "Nhãn sản phẩm", count: tags.length },
            { value: "empty_action", label: en ? "Empty table with action" : "Bảng trống có nút", count: 0 },
          ]}
        />
        <div {...pageTabPanelProps(tabsId, mode)}>
          {mode === "has_many" ? (
            <Card
              title={en ? "Customer orders" : "Đơn hàng của khách"}
              icon="clipboard"
              divider
              actions={
                <Button
                  kind="primary"
                  size="sm"
                  icon={<Plus aria-hidden="true" className="size-4" strokeWidth={2.2} />}
                  onClick={() => setCreateOpen(true)}
                >
                  {en ? "Create order" : "Tạo đơn hàng"}
                </Button>
              }
            >
              <DataTable
                mode="client"
                embedded
                mobile="cards"
                caption={en ? "Customer orders" : "Đơn hàng của khách"}
                columns={orderCols}
                rows={orders}
                rowKey={(r) => r._key}
                pageSizes={[10, 25, 50]}
                noun={en ? "order" : "đơn hàng"}
              />
            </Card>
          ) : mode === "belongs_to_many" ? (
            <Card
              title={en ? "Product tags" : "Nhãn sản phẩm"}
              icon="tag"
              divider
              actions={
                <Button
                  kind="primary"
                  size="sm"
                  icon={<Link2 aria-hidden="true" className="size-4" strokeWidth={2} />}
                  onClick={() => setAttachOpen(true)}
                >
                  {en ? "Attach tag" : "Thêm nhãn"}
                </Button>
              }
            >
              <DataTable
                mode="client"
                embedded
                mobile="cards"
                caption={en ? "Product tags" : "Nhãn sản phẩm"}
                columns={tagCols}
                rows={tags}
                rowKey={(r) => r._key}
                pageSizes={[10, 25, 50]}
                noun={en ? "tag" : "nhãn"}
                empty={tagsEmptyView}
                rowActions={tagActions}
              />
            </Card>
          ) : (
            <Card title={en ? "Tags" : "Nhãn"} icon="tag" divider>
              <DataTable
                mode="client"
                embedded
                mobile="cards"
                caption={en ? "Product tags" : "Nhãn sản phẩm"}
                columns={tagCols}
                rows={[]}
                rowKey={(r) => r._key}
                pageSizes={[10, 25, 50]}
                noun={en ? "tag" : "nhãn"}
                empty={tagsEmptyView}
              />
            </Card>
          )}
        </div>
      </div>

      <Dialog
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        closeOnBackdrop={false}
        title={en ? "Create order" : "Tạo đơn hàng"}
        footer={
          <>
            <Button kind="secondary" onClick={() => setCreateOpen(false)}>
              {en ? "Cancel" : "Huỷ"}
            </Button>
            <Button kind="primary" type="submit" form="showcase-rel-create">
              {en ? "Create order" : "Tạo đơn hàng"}
            </Button>
          </>
        }
      >
        <form id="showcase-rel-create" onSubmit={handleCreateOrder} className="space-y-3">
          <div className="flex flex-col gap-1.5">
            <label htmlFor={codeId} className="text-[13.5px] font-semibold text-ink">
              {en ? "Order code" : "Mã đơn"}
            </label>
            <TextInput id={codeId} value={newCode} onChange={(e) => setNewCode(e.target.value)} />
          </div>
          <div className="flex flex-col gap-1.5">
            <label htmlFor={totalId} className="text-[13.5px] font-semibold text-ink">
              {en ? "Total (VND)" : "Tổng tiền (đ)"}
            </label>
            <TextInput id={totalId} value={newTotal} onChange={(e) => setNewTotal(e.target.value)} inputMode="numeric" />
          </div>
        </form>
      </Dialog>

      <Dialog
        open={attachOpen}
        onClose={() => setAttachOpen(false)}
        closeOnBackdrop={false}
        title={en ? "Attach tag" : "Thêm nhãn"}
        footer={
          <>
            <Button kind="secondary" onClick={() => setAttachOpen(false)}>
              {en ? "Cancel" : "Huỷ"}
            </Button>
            <Button kind="primary" type="submit" form="showcase-rel-attach" disabled={!pickedTag}>
              {en ? "Attach" : "Thêm"}
            </Button>
          </>
        }
      >
        <form id="showcase-rel-attach" onSubmit={handleAttachTag} className="space-y-3">
          <div className="flex flex-col gap-1.5">
            <label htmlFor={attachId} className="text-[13.5px] font-semibold text-ink">
              {en ? "Select tag" : "Chọn nhãn"}
            </label>
            <Combobox
              id={attachId}
              value={pickedTag}
              onChange={setPickedTag}
              options={availableTags}
              placeholder={en ? "Search tag…" : "Tìm nhãn…"}
            />
          </div>
        </form>
      </Dialog>
    </ShowcaseFrame>
  );
}
