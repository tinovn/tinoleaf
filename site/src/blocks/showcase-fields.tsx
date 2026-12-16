"use client";
// Live interactive showcases for all 12 Form Fields and Form Section layout,
// reusing real renderer field components (`renderer/src/nodes/fields/*`) and `schema/v1/fixtures` data without network calls.
import { Button, Card, Combobox, DuoIcon, FormGrid, IconButton, PageTabs, SaveBar, StatusBadge, cx, pageTabPanelProps } from "@tino/ui";
import { Upload, X } from "lucide-react";
import { useId, useRef, useState } from "react";
import { en as rendererEn } from "../../../renderer/src/i18n/en";
import { vi as rendererVi } from "../../../renderer/src/i18n/vi";
import { CheckboxListField } from "../../../renderer/src/nodes/fields/checkbox-list-field";
import { DateField } from "../../../renderer/src/nodes/fields/date-field";
import { DatetimeField } from "../../../renderer/src/nodes/fields/datetime-field";
import { DependentSelectField } from "../../../renderer/src/nodes/fields/dependent-select-field";
import type { FieldContext, FieldIds } from "../../../renderer/src/nodes/fields/field-props";
import { FieldShell } from "../../../renderer/src/nodes/fields/field-shell";
import { MoneyField } from "../../../renderer/src/nodes/fields/money-field";
import { MultiSelectField } from "../../../renderer/src/nodes/fields/multi-select-field";
import { NumberField } from "../../../renderer/src/nodes/fields/number-field";
import { RadioField } from "../../../renderer/src/nodes/fields/radio-field";
import { RepeaterField } from "../../../renderer/src/nodes/fields/repeater-field";
import { SelectField } from "../../../renderer/src/nodes/fields/select-field";
import { TagsField } from "../../../renderer/src/nodes/fields/tags-field";
import { TextField } from "../../../renderer/src/nodes/fields/text-field";
import { TextareaField } from "../../../renderer/src/nodes/fields/textarea-field";
import { ToggleField } from "../../../renderer/src/nodes/fields/toggle-field";
import { deepCloneFieldValue } from "../../../renderer/src/form/repeater-utils";
import type {
  RepeaterField as RepeaterFieldSchema,
  RepeaterItem,
  Scalar,
  SelectField as SelectFieldSchema,
} from "../../../renderer/src/schema";
import categoriesFixture from "../../../schema/v1/fixtures/options.shop-categories.json";
import dependentOptionsRequestFixture from "../../../schema/v1/fixtures/options-request.shop-show-if-value.json";
import dependentOptionsPageFixture from "../../../schema/v1/fixtures/page.shop-products-edit-dependent-options.json";
import optionGroupsPageFixture from "../../../schema/v1/fixtures/page.shop-products-edit-option-groups.json";
import optionGroupsRecordFixture from "../../../schema/v1/fixtures/record.shop-product-option-groups.json";
import { useSiteEnv } from "../env";
import type { DocShowcaseKind } from "../lib/docs-types";
import { foldVietnamese } from "../lib/vietnamese-fold";
import { ShowcaseFrame } from "./showcase-frame";

const CATEGORY_OPTIONS = [
  ...categoriesFixture.data,
  { value: "5", label: "Bánh mì" },
  { value: "6", label: "Theo mùa" },
];

const OPTION_GROUPS_FIELD = optionGroupsPageFixture.form.sections[1]!.fields[0] as unknown as RepeaterFieldSchema;
const INITIAL_OPTION_GROUPS = optionGroupsRecordFixture.data.option_groups as unknown as RepeaterItem[];
const DEPENDENT_REPEATER = dependentOptionsPageFixture.form.sections[1]!.fields[0] as unknown as RepeaterFieldSchema;
const SHOW_IF_GROUP_FIELD = DEPENDENT_REPEATER.fields.find(
  (f): f is SelectFieldSchema => f.type === "select" && f.name === "show_if_group",
)!;
const SHOW_IF_VALUE_FIELD = DEPENDENT_REPEATER.fields.find(
  (f): f is SelectFieldSchema => f.type === "select" && f.name === "show_if_value",
)!;
const DEPENDENT_GROUPS_DATA = dependentOptionsRequestFixture.form.option_groups;

function makeIds(prefix: string, suffix: string): FieldIds {
  return { control: `${prefix}-${suffix}-c`, hint: `${prefix}-${suffix}-h`, error: `${prefix}-${suffix}-e` };
}

export function FieldAndLayoutShowcase({ kind }: { kind: DocShowcaseKind }) {
  const { lang } = useSiteEnv();
  const en = lang === "en";
  const prefix = useId();
  const ctx: FieldContext = {
    locale: lang,
    timezone: "Asia/Ho_Chi_Minh",
    text: en ? rendererEn : rendererVi,
    resource: "products",
    labels: { category_id: "Bánh kem" },
  };
  const noop = () => {};

  const [nameVal, setNameVal] = useState<Scalar>("Bánh kem dâu 20 cm");
  const [skuVal, setSkuVal] = useState<Scalar>("BK-0142");
  const [notesVal, setNotesVal] = useState<Scalar>(
    en ? "Fresh strawberry sponge cake with light cream, baked daily." : "Bánh bông lan kem tươi dâu Đà Lạt, làm mới mỗi sáng.",
  );
  const [statusVal, setStatusVal] = useState<Scalar>("paid");
  const [catVal, setCatVal] = useState<string | null>("3");
  const [catQuery, setCatQuery] = useState("");
  const [depGroupVal, setDepGroupVal] = useState<Scalar>(dependentOptionsRequestFixture.item.show_if_group);
  const [depValueVal, setDepValueVal] = useState<Scalar>("20cm");
  const [toggleVal, setToggleVal] = useState<Scalar>(true);
  const [stockVal, setStockVal] = useState<Scalar>(32);
  const [weightVal, setWeightVal] = useState<Scalar>(1.5);
  const [vndVal, setVndVal] = useState<Scalar>(390000);
  const [compareVal, setCompareVal] = useState<Scalar>(450000);
  const [usdVal, setUsdVal] = useState<Scalar>(1999);
  const [dateVal, setDateVal] = useState<Scalar>("2026-12-15");
  const [dtVal, setDtVal] = useState<Scalar>("2026-12-15T09:30:00+07:00");
  const [allergensVal, setAllergensVal] = useState<string[]>(["milk", "egg"]);
  const [channelsVal, setChannelsVal] = useState<string[]>(["web", "pos"]);
  const [tierVal, setTierVal] = useState<Scalar>("vip");
  const [deliveryVal, setDeliveryVal] = useState<Scalar>("pickup");
  const [tagsVal, setTagsVal] = useState<string[]>(en ? ["Message", "Candles"] : ["Ghi chữ", "Nến"]);
  const [uploadItems, setUploadItems] = useState<Array<{ value: string; name: string; sizeText: string; isImage: boolean; url: string }>>([
    {
      value: "products/covers/0193c8f29a.webp",
      name: "banh-kem-dau.webp",
      sizeText: "140 KB",
      isImage: true,
      url: "/images/panel-products.webp",
    },
  ]);
  const [uploadError, setUploadError] = useState<string | undefined>(undefined);
  const uploadInputRef = useRef<HTMLInputElement>(null);
  const [optionGroupsVal, setOptionGroupsVal] = useState<RepeaterItem[]>(() =>
    deepCloneFieldValue(INITIAL_OPTION_GROUPS) as RepeaterItem[],
  );
  const [activeTab, setActiveTab] = useState<"thong-tin" | "hien-thi">("thong-tin");
  const [tabValidated, setTabValidated] = useState(false);

  if (kind === "field-text") {
    const emptyErr = typeof nameVal === "string" && nameVal.trim() === "" ? (en ? "Name is required." : "Vui lòng nhập tên sản phẩm.") : undefined;
    return (
      <ShowcaseFrame valuePreview={{ name: nameVal || null, sku: skuVal || null }}>
        <Card>
          <FormGrid>
            <TextField
              field={{ type: "text", name: "name", label: en ? "Product name" : "Tên sản phẩm", required: true, max_length: 160, placeholder: en ? "Enter product name" : "Nhập tên bánh" }}
              value={nameVal}
              onChange={setNameVal}
              onBlur={noop}
              error={emptyErr}
              ids={makeIds(prefix, "name")}
              ctx={ctx}
            />
            <TextField
              field={{ type: "text", name: "sku", label: "SKU", mono: true, max_length: 40, suffix: "VN", hint: en ? "Uppercase ASCII code, max 40 characters." : "Mã đơn cách tối đa 40 ký tự." }}
              value={skuVal}
              onChange={setSkuVal}
              onBlur={noop}
              ids={makeIds(prefix, "sku")}
              ctx={ctx}
            />
          </FormGrid>
        </Card>
      </ShowcaseFrame>
    );
  }

  if (kind === "field-textarea") {
    return (
      <ShowcaseFrame valuePreview={{ description: notesVal }}>
        <Card>
          <TextareaField
            field={{ type: "textarea", name: "description", label: en ? "Description" : "Mô tả sản phẩm", rows: 4, max_length: 500, hint: en ? "Shown on the storefront product detail page." : "Hiển thị ở trang chi tiết sản phẩm." }}
            value={notesVal}
            onChange={setNotesVal}
            onBlur={noop}
            ids={makeIds(prefix, "desc")}
            ctx={ctx}
          />
        </Card>
      </ShowcaseFrame>
    );
  }

  if (kind === "field-select") {
    const filteredCats = CATEGORY_OPTIONS.filter((o) => !catQuery.trim() || o.label.toLowerCase().includes(catQuery.trim().toLowerCase()));
    const relField = { type: "select" as const, name: "category_id", label: en ? "Category (belongs_to)" : "Danh mục (quan hệ belongs_to)", searchable: true, hint: en ? "Loaded from _options/products/category_id" : "Tải từ _options/products/category_id" };
    const relIds = makeIds(prefix, "cat");
    const depCtx: FieldContext = {
      ...ctx,
      scopeValues: { show_if_group: depGroupVal, show_if_value: depValueVal },
      formValues: {
        ...dependentOptionsRequestFixture.form,
        show_if_group: depGroupVal,
        show_if_value: depValueVal,
      },
      resolveServerOptions: (fieldPath, req) => {
        const q = foldVietnamese((req.q ?? "").trim());
        if (fieldPath === "show_if_group") {
          const choices = DEPENDENT_GROUPS_DATA.slice(0, 2).map((group) => ({
            value: group.code ?? group.name,
            label: group.name,
          }));
          return q ? choices.filter((c) => foldVietnamese(c.label).includes(q)) : choices;
        }
        const selectedGroup = req.form.show_if_group;
        const found = DEPENDENT_GROUPS_DATA.find((group) => (group.code ?? group.name) === selectedGroup);
        const choices = (found?.values ?? []).map((entry) => ({
          value: ("code" in entry && typeof entry.code === "string" ? entry.code : entry.label),
          label: entry.label,
        }));
        return q ? choices.filter((c) => foldVietnamese(c.label).includes(q)) : choices;
      },
    };
    const depGroupField: SelectFieldSchema = en
      ? {
          ...SHOW_IF_GROUP_FIELD,
          label: "Show when group (options_from_server)",
          hint: "Lists preceding option groups computed on the server.",
          placeholder: "Always visible",
        }
      : SHOW_IF_GROUP_FIELD;
    const depValueField: SelectFieldSchema = en
      ? {
          ...SHOW_IF_VALUE_FIELD,
          label: "Show when value (depends_on)",
          placeholder: "Choose a value from the group above",
        }
      : SHOW_IF_VALUE_FIELD;
    return (
      <ShowcaseFrame
        valuePreview={{
          status: statusVal,
          category_id: catVal,
          show_if_group: depGroupVal,
          show_if_value: depValueVal,
        }}
        onReset={() => {
          setStatusVal("paid");
          setCatVal("3");
          setCatQuery("");
          setDepGroupVal(dependentOptionsRequestFixture.item.show_if_group);
          setDepValueVal("20cm");
        }}
      >
        <Card>
          <FormGrid>
            <SelectField
              field={{
                type: "select",
                name: "status",
                label: en ? "Order status (static)" : "Trạng thái đơn (tĩnh)",
                options: [
                  { value: "new", label: en ? "Pending" : "Chờ xử lý" },
                  { value: "ship", label: en ? "Shipping" : "Đang giao" },
                  { value: "paid", label: en ? "Paid" : "Đã thanh toán" },
                  { value: "cancel", label: en ? "Cancelled" : "Đã huỷ" },
                ],
              }}
              value={statusVal}
              onChange={setStatusVal}
              onBlur={noop}
              ids={makeIds(prefix, "status")}
              ctx={ctx}
            />
            <FieldShell field={relField} ids={relIds}>
              <Combobox
                id={relIds.control}
                label={relField.label}
                value={catVal}
                onChange={setCatVal}
                options={filteredCats}
                onQueryChange={setCatQuery}
                placeholder={ctx.text.selectPlaceholder}
              />
            </FieldShell>
          </FormGrid>
          <div className="mt-5 border-t border-line pt-5">
            <FormGrid>
              <DependentSelectField
                field={depGroupField}
                value={depGroupVal}
                onChange={(next) => {
                  setDepGroupVal(next);
                  if (next !== depGroupVal) setDepValueVal(null);
                }}
                onBlur={noop}
                ids={makeIds(prefix, "dep-group")}
                ctx={depCtx}
              />
              <DependentSelectField
                field={depValueField}
                value={depValueVal}
                onChange={setDepValueVal}
                onBlur={noop}
                ids={makeIds(prefix, "dep-value")}
                ctx={depCtx}
              />
            </FormGrid>
          </div>
        </Card>
      </ShowcaseFrame>
    );
  }

  if (kind === "field-toggle") {
    return (
      <ShowcaseFrame valuePreview={{ is_visible: toggleVal }}>
        <Card>
          <ToggleField
            field={{ type: "toggle", name: "is_visible", label: en ? "Visible in the shop" : "Hiện trên cửa hàng", hint: en ? "Turn off to hide this item without deleting it." : "Tắt để tạm ẩn món bánh khỏi trang bán hàng." }}
            value={toggleVal}
            onChange={setToggleVal}
            onBlur={noop}
            ids={makeIds(prefix, "vis")}
            ctx={ctx}
          />
        </Card>
      </ShowcaseFrame>
    );
  }

  if (kind === "field-number") {
    return (
      <ShowcaseFrame valuePreview={{ stock: stockVal, weight: weightVal }}>
        <Card>
          <FormGrid>
            <NumberField
              field={{ type: "number", name: "stock", label: en ? "Stock quantity" : "Tồn kho", min: 0, step: 1, suffix: en ? "pcs" : "cái" }}
              value={stockVal}
              onChange={setStockVal}
              onBlur={noop}
              ids={makeIds(prefix, "stock")}
              ctx={ctx}
            />
            <NumberField
              field={{ type: "number", name: "weight", label: en ? "Net weight" : "Khối lượng", min: 0, max: 99.5, step: 0.5, suffix: "kg" }}
              value={weightVal}
              onChange={setWeightVal}
              onBlur={noop}
              ids={makeIds(prefix, "weight")}
              ctx={ctx}
            />
          </FormGrid>
        </Card>
      </ShowcaseFrame>
    );
  }

  if (kind === "field-money") {
    return (
      <ShowcaseFrame valuePreview={{ price_vnd: vndVal, price_usd_cents: usdVal }}>
        <Card>
          <FormGrid>
            <MoneyField
              field={{ type: "money", name: "price", label: en ? "Price (VND)" : "Giá bán (VND)", currency: "VND", min: 0, hint: en ? "Stored as integer dong." : "Lưu số nguyên theo đồng." }}
              value={vndVal}
              onChange={setVndVal}
              onBlur={noop}
              ids={makeIds(prefix, "vnd")}
              ctx={ctx}
            />
            <MoneyField
              field={{ type: "money", name: "usd_amount", label: en ? "Export price (USD)" : "Giá xuất khẩu (USD)", currency: "USD", decimals: 2, min: 0, hint: en ? "Stored as integer cents (decimals: 2)." : "Lưu số nguyên theo xu (decimals: 2)." }}
              value={usdVal}
              onChange={setUsdVal}
              onBlur={noop}
              ids={makeIds(prefix, "usd")}
              ctx={ctx}
            />
          </FormGrid>
        </Card>
      </ShowcaseFrame>
    );
  }

  if (kind === "field-date") {
    return (
      <ShowcaseFrame valuePreview={{ available_on: dateVal }}>
        <Card className="max-w-md">
          <DateField
            field={{ type: "date", name: "available_on", label: en ? "Available date" : "Ngày mở bán", hint: en ? "ISO calendar date YYYY-MM-DD." : "Ngày lịch chuẩn YYYY-MM-DD." }}
            value={dateVal}
            onChange={setDateVal}
            onBlur={noop}
            ids={makeIds(prefix, "date")}
            ctx={ctx}
          />
        </Card>
      </ShowcaseFrame>
    );
  }

  if (kind === "field-datetime") {
    return (
      <ShowcaseFrame valuePreview={{ placed_at: dtVal }}>
        <Card className="max-w-md">
          <DatetimeField
            field={{ type: "datetime", name: "placed_at", label: en ? "Scheduled time (Asia/Ho_Chi_Minh)" : "Thời điểm mở bán (Asia/Ho_Chi_Minh)", hint: en ? "Converted to RFC 3339 with +07:00 offset." : "Tự chuyển sang chuỗi RFC 3339 có độ lệch +07:00." }}
            value={dtVal}
            onChange={setDtVal}
            onBlur={noop}
            ids={makeIds(prefix, "dt")}
            ctx={ctx}
          />
        </Card>
      </ShowcaseFrame>
    );
  }

  if (kind === "field-multi-select") {
    return (
      <ShowcaseFrame
        valuePreview={{ allergens: allergensVal }}
        onReset={() => setAllergensVal(["milk", "egg"])}
      >
        <Card className="max-w-lg">
          <MultiSelectField
            field={{
              type: "multi_select",
              name: "allergens",
              label: en ? "Allergens" : "Chất gây dị ứng",
              searchable: true,
              max_items: 4,
              hint: en ? "Filter without accents or press Backspace to remove the last chip." : "Gõ tìm không cần dấu hoặc nhấn Backspace để gỡ thẻ cuối.",
              options: [
                { value: "milk", label: en ? "Milk" : "Sữa" },
                { value: "egg", label: en ? "Egg" : "Trứng" },
                { value: "nut", label: en ? "Tree nuts" : "Hạt" },
                { value: "gluten", label: "Gluten" },
              ],
            }}
            value={allergensVal}
            onChange={setAllergensVal}
            onBlur={noop}
            ids={makeIds(prefix, "multi")}
            ctx={ctx}
          />
        </Card>
      </ShowcaseFrame>
    );
  }

  if (kind === "field-checkbox-list") {
    return (
      <ShowcaseFrame
        valuePreview={{ channels: channelsVal }}
        onReset={() => setChannelsVal(["web", "pos"])}
      >
        <Card>
          <CheckboxListField
            field={{
              type: "checkbox_list",
              name: "channels",
              label: en ? "Sales channels" : "Kênh mở bán",
              columns: 2,
              bulk_toggleable: true,
              hint: en ? "Choose where customers can order this cake." : "Chọn các kênh khách hàng có thể đặt mua món bánh này.",
              options: [
                {
                  value: "web",
                  label: en ? "Storefront website" : "Website cửa hàng",
                  description: en ? "Same-day online delivery" : "Đặt giao tận nơi trong ngày",
                },
                {
                  value: "pos",
                  label: en ? "Bakery counter" : "Quầy tại tiệm",
                  description: en ? "Sold directly at the counter" : "Bán trực tiếp tại quầy",
                },
                {
                  value: "delivery",
                  label: en ? "Delivery apps" : "Ứng dụng giao hàng",
                  description: en ? "Synced to courier partner menus" : "Đồng bộ thực đơn đối tác giao nhận",
                },
                {
                  value: "wholesale",
                  label: en ? "Events & catering" : "Đặt tiệc số lượng lớn",
                  description: en ? "Pre-orders 48 hours ahead" : "Đặt trước tối thiểu 48 giờ",
                },
              ],
            }}
            value={channelsVal}
            onChange={setChannelsVal}
            onBlur={noop}
            ids={makeIds(prefix, "checks")}
            ctx={ctx}
          />
        </Card>
      </ShowcaseFrame>
    );
  }

  if (kind === "field-radio") {
    return (
      <ShowcaseFrame
        valuePreview={{ tier: tierVal, fulfillment: deliveryVal }}
        onReset={() => {
          setTierVal("vip");
          setDeliveryVal("pickup");
        }}
      >
        <Card>
          <div className="space-y-5">
            <RadioField
              field={{
                type: "radio",
                name: "tier",
                label: en ? "Customer tier (cards)" : "Hạng khách hàng (dạng thẻ)",
                cards: true,
                required: true,
                options: [
                  {
                    value: "regular",
                    label: en ? "Regular" : "Thường",
                    description: en ? "Standard 1% loyalty points" : "Tích điểm cơ bản 1%",
                  },
                  {
                    value: "vip",
                    label: en ? "VIP" : "Thân thiết",
                    description: en ? "Birthday gift and free nearby delivery" : "Ưu đãi sinh nhật và miễn phí giao gần",
                  },
                  {
                    value: "new",
                    label: en ? "New" : "Mới",
                    description: en ? "Registered within the last 30 days" : "Khách vừa đăng ký trong 30 ngày",
                  },
                ],
              }}
              value={tierVal}
              onChange={setTierVal}
              onBlur={noop}
              ids={makeIds(prefix, "radio-cards")}
              ctx={ctx}
            />
            <RadioField
              field={{
                type: "radio",
                name: "fulfillment",
                label: en ? "Fulfillment method (list)" : "Hình thức nhận hàng (danh sách)",
                options: [
                  {
                    value: "pickup",
                    label: en ? "Pick up in store" : "Nhận tại tiệm",
                    description: en ? "Ready within 2 hours" : "Sẵn sàng sau 2 giờ đặt",
                  },
                  {
                    value: "courier",
                    label: en ? "Refrigerated courier" : "Giao lạnh tận nơi",
                    description: en ? "Insulated box with dry ice" : "Hộp cách nhiệt kèm đá khô",
                  },
                ],
              }}
              value={deliveryVal}
              onChange={setDeliveryVal}
              onBlur={noop}
              ids={makeIds(prefix, "radio-list")}
              ctx={ctx}
            />
          </div>
        </Card>
      </ShowcaseFrame>
    );
  }

  if (kind === "field-tags") {
    return (
      <ShowcaseFrame
        valuePreview={{ options: tagsVal }}
        onReset={() => setTagsVal(en ? ["Message", "Candles"] : ["Ghi chữ", "Nến"])}
      >
        <Card>
          <TagsField
            field={{
              type: "tags",
              name: "options",
              label: en ? "Serving options" : "Tuỳ chọn kèm theo",
              suggestions: en ? ["Message", "Candles", "Gift box", "Express delivery"] : ["Ghi chữ", "Nến", "Hộp quà", "Giao nhanh"],
              max_items: 6,
              max_tag_length: 32,
              hint: en ? "Pick a suggestion chip or type a custom tag and press Enter." : "Chọn nhanh từ gợi ý hoặc gõ thêm tuỳ chọn rồi nhấn Enter.",
            }}
            value={tagsVal}
            onChange={setTagsVal}
            onBlur={noop}
            ids={makeIds(prefix, "tags")}
            ctx={ctx}
          />
        </Card>
      </ShowcaseFrame>
    );
  }

  if (kind === "field-file-upload") {
    const uploadIds = makeIds(prefix, "upload");
    const uploadField = {
      type: "file_upload" as const,
      name: "image_path",
      label: en ? "Product image" : "Ảnh sản phẩm",
      image: true,
      max_kb: 2048,
      accept: ["image/jpeg", "image/png", "image/webp", "image/gif"] as [string, ...string[]],
      hint: en
        ? "Simulated local upload — SVG/HTML and files over 2 MB are rejected."
        : "Mô phỏng chọn tệp cục bộ — chặn SVG/HTML và tệp vượt quá 2 MB.",
    };
    const handlePickLocal = (picked: File | null) => {
      if (!picked) return;
      setUploadError(undefined);
      const lowerName = picked.name.toLowerCase();
      if (picked.type === "image/svg+xml" || lowerName.endsWith(".svg") || lowerName.endsWith(".html")) {
        setUploadError(en ? "SVG and HTML files are blocked for security." : "Chặn tệp SVG và HTML để bảo vệ CSP.");
        return;
      }
      if (picked.size > 2048 * 1024) {
        setUploadError(en ? "File exceeds the maximum size of 2 MB." : "Tệp vượt quá dung lượng tối đa 2 MB.");
        return;
      }
      const isRaster = ["image/jpeg", "image/png", "image/webp", "image/gif"].includes(picked.type);
      const kb = Math.max(1, Math.ceil(picked.size / 1024));
      setUploadItems([
        {
          value: `upload:${Math.random().toString(16).slice(2, 18).padEnd(32, "0")}`,
          name: picked.name,
          sizeText: `${kb} KB`,
          isImage: isRaster,
          url: "/images/panel-form.webp",
        },
      ]);
    };

    return (
      <ShowcaseFrame
        valuePreview={{ image_path: uploadItems[0]?.value ?? null }}
        onReset={() => {
          setUploadError(undefined);
          setUploadItems([
            {
              value: "products/covers/0193c8f29a.webp",
              name: "banh-kem-dau.webp",
              sizeText: "140 KB",
              isImage: true,
              url: "/images/panel-products.webp",
            },
          ]);
        }}
      >
        <Card>
          <FieldShell field={uploadField} ids={uploadIds} error={uploadError}>
            <div
              className={cx(
                "rounded-xl border border-dashed bg-panel-2 p-4 transition-colors",
                uploadError ? "border-bad-dot focus-within:border-brand-ink" : "border-line-2 focus-within:border-brand-ink hover:border-ink-4",
              )}
            >
              <input
                ref={uploadInputRef}
                id={uploadIds.control}
                type="file"
                accept="image/jpeg,image/png,image/webp,image/gif"
                aria-label={uploadField.label}
                className="sr-only"
                onChange={(e) => {
                  const next = e.target.files?.[0] ?? null;
                  e.target.value = "";
                  handlePickLocal(next);
                }}
              />
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex min-w-0 items-center gap-3">
                  <span className="grid size-10 shrink-0 place-items-center rounded-tile bg-panel text-ink-3 shadow-ctl">
                    <Upload aria-hidden="true" className="size-5" strokeWidth={2} />
                  </span>
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-ink">
                      {en ? "Drop an image here or choose one" : "Kéo thả ảnh vào đây hoặc bấm để chọn"}
                    </p>
                    <p className="text-xs text-ink-3 tabular-nums">{en ? "Up to 2 MB" : "Tối đa 2 MB"}</p>
                  </div>
                </div>
                <Button kind="secondary" size="sm" onClick={() => uploadInputRef.current?.click()}>
                  {en ? "Choose image" : "Chọn ảnh"}
                </Button>
              </div>
              {uploadItems.length > 0 && (
                <ul className="mt-3 flex flex-col gap-2 border-t border-line pt-3">
                  {uploadItems.map((item) => (
                    <li key={item.value} className="flex items-center gap-3 rounded-lg border border-line bg-panel p-2.5">
                      {item.isImage ? (
                        <img
                          src={item.url}
                          alt={item.name}
                          loading="lazy"
                          className="size-16 shrink-0 rounded-lg bg-panel-2 object-cover ring-1 ring-line"
                        />
                      ) : (
                        <span className="grid size-12 shrink-0 place-items-center rounded-lg bg-panel-2 text-ink-2 ring-1 ring-line">
                          <DuoIcon name="doc" className="size-6" />
                        </span>
                      )}
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium text-ink">{item.name}</p>
                        <div className="mt-0.5 flex flex-wrap items-center gap-2">
                          <span className="text-xs text-ink-3 tabular-nums">{item.sizeText}</span>
                          {item.value.startsWith("upload:") && (
                            <StatusBadge tone="ok">{en ? "Uploaded" : "Đã tải lên"}</StatusBadge>
                          )}
                        </div>
                      </div>
                      <IconButton
                        label={en ? `Remove ${item.name}` : `Xoá ${item.name}`}
                        onClick={() => {
                          setUploadError(undefined);
                          setUploadItems([]);
                        }}
                        className="size-8! bg-panel! text-ink-2! shadow-ctl hover:text-bad!"
                      >
                        <X aria-hidden="true" className="size-4" strokeWidth={2} />
                      </IconButton>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </FieldShell>
        </Card>
      </ShowcaseFrame>
    );
  }

  if (kind === "field-repeater") {
    return (
      <ShowcaseFrame
        valuePreview={{ option_groups: optionGroupsVal }}
        onReset={() => setOptionGroupsVal(deepCloneFieldValue(INITIAL_OPTION_GROUPS) as RepeaterItem[])}
      >
        <Card>
          <RepeaterField
            field={OPTION_GROUPS_FIELD}
            value={optionGroupsVal}
            onChange={setOptionGroupsVal}
            onBlur={noop}
            ids={makeIds(prefix, "repeater")}
            ctx={ctx}
          />
        </Card>
      </ShowcaseFrame>
    );
  }

  if (kind === "layout-tabs") {
    const nameMissing = typeof nameVal !== "string" || nameVal.trim() === "";
    const skuMissing = typeof skuVal !== "string" || skuVal.trim() === "";
    const tab1ErrorCount = (tabValidated && nameMissing ? 1 : 0) + (tabValidated && skuMissing ? 1 : 0);
    const tabsPrefix = `${prefix}-layout-tabs`;
    const tab1ErrorText = (n: number) => (en ? `${n} ${n === 1 ? "error" : "errors"}` : `${n} lỗi`);
    const handleCheckTabs = () => {
      setTabValidated(true);
      if (nameMissing || skuMissing) {
        setActiveTab("thong-tin");
      }
    };
    return (
      <ShowcaseFrame
        valuePreview={{
          active_tab: activeTab,
          name: nameVal || null,
          sku: skuVal || null,
          price: vndVal,
          options: tagsVal,
          is_visible: toggleVal,
        }}
        onReset={() => {
          setNameVal("Bánh kem dâu 20 cm");
          setSkuVal("BK-0142");
          setVndVal(390000);
          setTagsVal(en ? ["Message", "Candles"] : ["Ghi chữ", "Nến"]);
          setToggleVal(true);
          setActiveTab("thong-tin");
          setTabValidated(false);
        }}
      >
        <div>
          <PageTabs
            label={en ? "Form sections" : "Mục biểu mẫu"}
            idPrefix={tabsPrefix}
            value={activeTab}
            onChange={setActiveTab}
            tabs={[
              {
                value: "thong-tin",
                label: en ? "Details & pricing" : "Thông tin & Giá",
                count: tab1ErrorCount > 0 ? tab1ErrorText(tab1ErrorCount) : undefined,
                countTone: tab1ErrorCount > 0 ? "bad" : undefined,
              },
              {
                value: "hien-thi",
                label: en ? "Description & options" : "Mô tả & Tuỳ chọn",
              },
            ]}
          />
          <div {...pageTabPanelProps(tabsPrefix, activeTab)}>
            {activeTab === "thong-tin" ? (
              <Card
                title={en ? "Product details" : "Thông tin sản phẩm"}
                sub={en ? "Clear Name then switch tabs and press Save to see error jump." : "Thử xoá trống Tên rồi sang tab 2 và bấm Lưu để xem tự nhảy về tab có lỗi."}
                flush
              >
                <div className="px-5 pb-5 max-sm:px-4 max-sm:pb-4">
                  <div className="grid grid-cols-1 gap-x-5 gap-y-4 md:grid-cols-2 lg:grid-cols-3 [&>*]:min-w-0">
                    <div className="min-w-0 md:col-span-2 lg:col-span-2">
                      <TextField
                        field={{ type: "text", name: "name", label: en ? "Name" : "Tên sản phẩm", required: true }}
                        value={nameVal}
                        onChange={setNameVal}
                        onBlur={() => setTabValidated(true)}
                        error={tabValidated && nameMissing ? (en ? "This field is required." : "Ô này không được để trống.") : undefined}
                        ids={makeIds(prefix, "tab-name")}
                        ctx={ctx}
                      />
                    </div>
                    <TextField
                      field={{ type: "text", name: "sku", label: "SKU", mono: true, required: true }}
                      value={skuVal}
                      onChange={setSkuVal}
                      onBlur={() => setTabValidated(true)}
                      error={tabValidated && skuMissing ? (en ? "This field is required." : "Ô này không được để trống.") : undefined}
                      ids={makeIds(prefix, "tab-sku")}
                      ctx={ctx}
                    />
                    <div className="col-span-full min-w-0">
                      <MoneyField
                        field={{ type: "money", name: "price", label: en ? "Price" : "Giá bán", currency: "VND", min: 0 }}
                        value={vndVal}
                        onChange={setVndVal}
                        onBlur={noop}
                        ids={makeIds(prefix, "tab-price")}
                        ctx={ctx}
                      />
                    </div>
                  </div>
                </div>
                <SaveBar note={en ? "Values stay intact across tabs." : "Dữ liệu giữ nguyên khi chuyển tab."}>
                  <Button size="sm" onClick={handleCheckTabs}>
                    {en ? "Save" : "Lưu"}
                  </Button>
                </SaveBar>
              </Card>
            ) : (
              <Card title={en ? "Storefront & options" : "Mô tả & tuỳ chọn"} flush>
                <div className="space-y-4 px-5 pb-5 max-sm:px-4 max-sm:pb-4">
                  <TagsField
                    field={{
                      type: "tags",
                      name: "options",
                      label: en ? "Serving options" : "Tuỳ chọn kèm theo",
                      suggestions: en ? ["Message", "Candles", "Gift box"] : ["Ghi chữ", "Nến", "Hộp quà"],
                      max_items: 6,
                    }}
                    value={tagsVal}
                    onChange={setTagsVal}
                    onBlur={noop}
                    ids={makeIds(prefix, "tab-tags")}
                    ctx={ctx}
                  />
                  <ToggleField
                    field={{ type: "toggle", name: "is_visible", label: en ? "Visible in the shop" : "Hiện trên cửa hàng" }}
                    value={toggleVal}
                    onChange={setToggleVal}
                    onBlur={noop}
                    ids={makeIds(prefix, "tab-vis")}
                    ctx={ctx}
                  />
                </div>
                <SaveBar note={en ? "Save validates fields in every tab." : "Bấm Lưu sẽ kiểm dữ liệu của mọi tab."}>
                  <Button
                    kind="secondary"
                    size="sm"
                    onClick={() => {
                      setNameVal("");
                      setTabValidated(true);
                      setActiveTab("thong-tin");
                    }}
                  >
                    {en ? "Simulate Tab 1 error" : "Thử lỗi ở Tab 1"}
                  </Button>
                  <Button size="sm" onClick={handleCheckTabs}>
                    {en ? "Save" : "Lưu"}
                  </Button>
                </SaveBar>
              </Card>
            )}
          </div>
        </div>
      </ShowcaseFrame>
    );
  }

  if (kind === "layout-fieldset") {
    return (
      <ShowcaseFrame
        valuePreview={{
          name: nameVal,
          sku: skuVal,
          price: vndVal,
          compare_price: compareVal,
          stock: stockVal,
        }}
        onReset={() => {
          setNameVal("Bánh kem dâu 20 cm");
          setSkuVal("BK-0142");
          setVndVal(390000);
          setCompareVal(450000);
          setStockVal(32);
        }}
      >
        <Card
          title={en ? "Product details" : "Thông tin sản phẩm"}
          sub={en ? "3-column section with a flat 3-column Fieldset inside." : "Section 3 cột chứa khung Fieldset phẳng 3 cột bên trong."}
        >
          <div className="grid grid-cols-1 gap-x-5 gap-y-4 md:grid-cols-2 lg:grid-cols-3 [&>*]:min-w-0">
            <div className="min-w-0 md:col-span-2 lg:col-span-2">
              <TextField
                field={{ type: "text", name: "name", label: en ? "Product name" : "Tên sản phẩm", required: true }}
                value={nameVal}
                onChange={setNameVal}
                onBlur={noop}
                ids={makeIds(prefix, "fs-name")}
                ctx={ctx}
              />
            </div>
            <TextField
              field={{ type: "text", name: "sku", label: "SKU", mono: true, required: true }}
              value={skuVal}
              onChange={setSkuVal}
              onBlur={noop}
              ids={makeIds(prefix, "fs-sku")}
              ctx={ctx}
            />
            <fieldset className="col-span-full min-w-0 rounded-tile border border-line bg-panel-2/50 p-4">
              <legend className="px-1.5 text-[13px] font-semibold text-ink-2">
                {en ? "Pricing & stock" : "Giá & Tồn kho"}
              </legend>
              <div className="mt-2 grid grid-cols-1 gap-x-5 gap-y-4 md:grid-cols-2 lg:grid-cols-3 [&>*]:min-w-0">
                <MoneyField
                  field={{ type: "money", name: "price", label: en ? "Price" : "Giá bán", currency: "VND", required: true, min: 0 }}
                  value={vndVal}
                  onChange={setVndVal}
                  onBlur={noop}
                  ids={makeIds(prefix, "fs-price")}
                  ctx={ctx}
                />
                <MoneyField
                  field={{ type: "money", name: "compare_price", label: en ? "Compare-at price" : "Giá so sánh", currency: "VND", min: 0 }}
                  value={compareVal}
                  onChange={setCompareVal}
                  onBlur={noop}
                  ids={makeIds(prefix, "fs-compare")}
                  ctx={ctx}
                />
                <NumberField
                  field={{ type: "number", name: "stock", label: en ? "Stock" : "Tồn kho", min: 0, suffix: en ? "pcs" : "cái" }}
                  value={stockVal}
                  onChange={setStockVal}
                  onBlur={noop}
                  ids={makeIds(prefix, "fs-stock")}
                  ctx={ctx}
                />
              </div>
            </fieldset>
          </div>
        </Card>
      </ShowcaseFrame>
    );
  }

  // layout-section: two-column Form::columns(2) with main section and .aside() side section.
  return (
    <ShowcaseFrame valuePreview={{ name: nameVal, price: vndVal, stock: stockVal, is_visible: toggleVal }}>
      <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-[minmax(0,1.45fr)_minmax(0,1fr)]">
        <Card title={en ? "Product details" : "Thông tin sản phẩm"} sub={en ? "Main section (left column)" : "Khu chính bên trái"}>
          <div className="space-y-4">
            <TextField
              field={{ type: "text", name: "name", label: en ? "Name" : "Tên bánh", required: true }}
              value={nameVal}
              onChange={setNameVal}
              onBlur={noop}
              ids={makeIds(prefix, "sec-name")}
              ctx={ctx}
            />
            <TextareaField
              field={{ type: "textarea", name: "description", label: en ? "Description" : "Mô tả", rows: 3 }}
              value={notesVal}
              onChange={setNotesVal}
              onBlur={noop}
              ids={makeIds(prefix, "sec-desc")}
              ctx={ctx}
            />
          </div>
        </Card>
        <Card title={en ? "Pricing & inventory" : "Giá & tồn kho"} sub={en ? "Aside section (.aside())" : "Cột phụ bên phải (.aside())"}>
          <div className="space-y-4">
            <MoneyField
              field={{ type: "money", name: "price", label: en ? "Price" : "Giá bán", currency: "VND", min: 0 }}
              value={vndVal}
              onChange={setVndVal}
              onBlur={noop}
              ids={makeIds(prefix, "sec-price")}
              ctx={ctx}
            />
            <NumberField
              field={{ type: "number", name: "stock", label: en ? "Stock" : "Tồn kho", min: 0, suffix: en ? "pcs" : "cái" }}
              value={stockVal}
              onChange={setStockVal}
              onBlur={noop}
              ids={makeIds(prefix, "sec-stock")}
              ctx={ctx}
            />
            <ToggleField
              field={{ type: "toggle", name: "is_visible", label: en ? "Visible" : "Đang bán" }}
              value={toggleVal}
              onChange={setToggleVal}
              onBlur={noop}
              ids={makeIds(prefix, "sec-vis")}
              ctx={ctx}
            />
          </div>
        </Card>
      </div>
    </ShowcaseFrame>
  );
}
