// Primary resource declaration for `ban-hang`: Đơn hàng (`don-hang`).
import type { RepeaterItem } from "@renderer/schema";
import { roundVnd, toHoChiMinhDate } from "../../../data";
import type { DemoResourceSpec } from "../../types";
import {
  CHANNEL_BADGES,
  CHANNEL_CHOICES,
  ORDER_STATUS_BADGES,
  ORDER_STATUS_CHOICES,
  PAYMENT_METHOD_CHOICES,
  PAYMENT_STATUS_BADGES,
  PAYMENT_STATUS_CHOICES,
} from "./shared";

export const donHangResource: DemoResourceSpec = {
  slug: "don-hang",
  label: "Đơn hàng",
  singularLabel: "đơn hàng",
  icon: "clipboard",
  titleField: "display_title",
  subtitleField: "code",
  conflictCheck: true,
  createAnother: true,
  belongsTo: {
    "customer.name": { resource: "khach-hang", foreignKey: "customer_id", titleField: "full_name" },
    "promotion.code": { resource: "khuyen-mai", foreignKey: "promotion_id", titleField: "code" },
    customer_id: { resource: "khach-hang", titleField: "full_name" },
    promotion_id: { resource: "khuyen-mai", titleField: "name" },
  },
  belongsToMany: {
    product_ids: { resource: "san-pham", titleField: "name" },
  },
  dependentOptions: {
    promotion_id: (_req, db) =>
      db
        .records("khuyen-mai")
        .filter((p) => p.status === "dang_chay")
        .map((p) => ({ value: p._key, label: `${String(p.code)} — ${String(p.name)}` })),
  },
  canRecord: (record) => {
    const status = String(record.status ?? "");
    const closed = status === "hoan_tat" || status === "da_huy" || status === "hoan_tien";
    return {
      update: true,
      delete: status !== "dang_giao",
      view: true,
      actions: {
        "xac-nhan-don": status === "cho_xac_nhan",
        "chuyen-dong-goi": status === "cho_xac_nhan" || status === "dang_dong_goi",
        "hoan-tat-don": status === "dang_dong_goi" || status === "dang_giao",
        "huy-don": !closed,
        "hoan-tien-don": status === "hoan_tat",
      },
    };
  },
  beforeSave: (data, { db }) => {
    const items = Array.isArray(data.items) ? (data.items as RepeaterItem[]) : [];
    const subtotal = items.reduce(
      (sum, it) => sum + Number(it.quantity ?? 0) * Number(it.unit_price ?? 0),
      0,
    );
    let discountAmount = 0;
    const promoId = typeof data.promotion_id === "string" ? data.promotion_id : "";
    if (promoId) {
      const promo = db.find("khuyen-mai", promoId);
      if (promo && subtotal >= Number(promo.min_order_amount ?? 0)) {
        if (promo.discount_type === "percent") {
          const raw = Math.round((subtotal * Number(promo.discount_value ?? 0)) / 100);
          discountAmount = roundVnd(Math.min(raw, Number(promo.max_discount ?? raw), subtotal));
        } else {
          discountAmount = Math.min(Number(promo.discount_value ?? 0), subtotal);
        }
      }
    }
    const channel = String(data.channel ?? "tai_quay");
    const shippingFee = channel === "tai_quay" ? 0 : Number(data.shipping_fee ?? 0);
    const totalAmount = Math.max(0, subtotal - discountAmount + shippingFee);
    const code = String(data.code ?? "DH-4200");
    const custName = db.relatedTitle("khach-hang", data.customer_id, "full_name") ?? "Khách lẻ";
    const productIds = Array.from(
      new Set(
        items
          .map((it) => (typeof it.product_id === "string" ? it.product_id : ""))
          .filter((id) => id.length > 0 && Boolean(db.find("san-pham", id))),
      ),
    );
    return {
      ...data,
      display_title: `${code} · ${custName}`,
      ...(productIds.length > 0 ? { product_ids: productIds } : {}),
      item_count: items.length,
      subtotal,
      discount_amount: discountAmount,
      shipping_fee: shippingFee,
      total_amount: totalAmount,
    };
  },
  tabFilter: {
    "hom-nay": (rec, db) => toHoChiMinhDate(rec.ordered_at) === db.anchorDate,
    "cho-xac-nhan": (rec) => rec.status === "cho_xac_nhan",
    "dang-xu-ly": (rec) => rec.status === "dang_dong_goi" || rec.status === "dang_giao",
    "hoan-tat": (rec) => rec.status === "hoan_tat",
  },
  listKpis: {
    spec: {
      items: [
        { id: "bh-kpi-today", label: "Đơn hàng hôm nay", format: "number", icon: "clock", color: "info", filter_tab: "hom-nay" },
        { id: "bh-kpi-pending", label: "Chờ xác nhận", format: "number", icon: "warning", color: "warning", filter_tab: "cho-xac-nhan" },
        { id: "bh-kpi-processing", label: "Đang gói và giao", format: "number", icon: "send", color: "info", filter_tab: "dang-xu-ly" },
        { id: "bh-kpi-revenue", label: "Doanh thu hoàn tất", format: "money", currency: "VND", icon: "coins", color: "success", filter_tab: "hoan-tat" },
      ],
      charts_label: "Xem biểu đồ cơ cấu kênh bán",
    },
    charts: [
      {
        type: "chart",
        schema: {
          type: "chart",
          id: "bh-list-chart-channel-donut",
          title: "Tỉ trọng đơn theo kênh bán",
          variant: "donut",
          format: "number",
        },
        compute: ({ db }) => {
          const all = db.records("don-hang");
          return {
            labels: CHANNEL_BADGES.map((b) => b.label),
            series: [
              {
                name: "Số đơn hàng",
                values: CHANNEL_BADGES.map((b) => all.filter((r) => r.channel === b.value).length),
              },
            ],
            summary: `${all.length.toLocaleString("vi-VN")} đơn`,
          };
        },
      },
    ],
    compute: (db) => {
      const all = db.records("don-hang");
      const todayCount = all.filter((r) => toHoChiMinhDate(r.ordered_at) === db.anchorDate).length;
      const pendingCount = all.filter((r) => r.status === "cho_xac_nhan").length;
      const processingCount = all.filter((r) => r.status === "dang_dong_goi" || r.status === "dang_giao").length;
      const revenue = all
        .filter((r) => r.status === "hoan_tat")
        .reduce((sum, r) => sum + Number(r.total_amount ?? 0), 0);
      return [
        { id: "bh-kpi-today", value: todayCount, note: "Phát sinh trong ngày làm việc" },
        { id: "bh-kpi-pending", value: pendingCount, note: "Cần xác nhận để chuyển đóng gói" },
        { id: "bh-kpi-processing", value: processingCount, note: "Đang soạn kiện và giao tới khách" },
        { id: "bh-kpi-revenue", value: revenue, note: "Tổng thành tiền các đơn hoàn tất" },
      ];
    },
  },
  table: {
    quick_view: true,
    soft_deletes: true,
    per_page: 25,
    default_sort: { column: "ordered_at", direction: "desc" },
    customizable: {
      locked_columns: ["code", "customer.name"],
      default_hidden_columns: ["item_count", "discount_amount", "payment_status"],
      default_density: "default",
    },
    csv_export: { filename: "don-hang-ban-le.csv", max_rows: 5000 },
    tabs: [
      { slug: "tat-ca", label: "Tất cả", is_all: true, badge: true },
      { slug: "hom-nay", label: "Hôm nay", icon: "clock", badge: true, badge_color: "info" },
      { slug: "cho-xac-nhan", label: "Chờ xác nhận", icon: "warning", badge: true, badge_color: "warning" },
      { slug: "dang-xu-ly", label: "Đang xử lý", icon: "send", badge: true, badge_color: "info" },
      { slug: "hoan-tat", label: "Hoàn tất", icon: "check", badge: true, badge_color: "success" },
    ],
    default_tab: "tat-ca",
    columns: [
      { type: "text", name: "code", label: "Mã đơn", mono: true, copyable: true, searchable: true, sortable: true },
      { type: "text", name: "customer.name", label: "Khách hàng", searchable: true, sortable: true },
      { type: "badge", name: "channel", label: "Kênh bán", sortable: true, options: CHANNEL_BADGES, hide_below: "md" },
      { type: "date", name: "ordered_at", label: "Thời điểm đặt", format: "datetime", sortable: true },
      { type: "number", name: "item_count", label: "Số dòng hàng", suffix: "món", sortable: true },
      { type: "money", name: "discount_amount", label: "Giảm giá", currency: "VND", sortable: true, summaries: ["sum"] },
      {
        type: "money",
        name: "total_amount",
        label: "Thành tiền",
        currency: "VND",
        sortable: true,
        summaries: ["sum", "avg"],
      },
      {
        type: "badge",
        name: "payment_status",
        label: "Thu tiền",
        sortable: true,
        options: PAYMENT_STATUS_BADGES,
        editable: {
          kind: "select",
          required: true,
          options: PAYMENT_STATUS_CHOICES,
        },
      },
      {
        type: "badge",
        name: "status",
        label: "Trạng thái",
        sortable: true,
        options: ORDER_STATUS_BADGES,
        editable: {
          kind: "select",
          required: true,
          options: ORDER_STATUS_CHOICES,
        },
      },
    ],
    filters: [
      { type: "select", name: "status", label: "Trạng thái", display: "chips", options: ORDER_STATUS_CHOICES },
      { type: "select", name: "channel", label: "Kênh bán", options: CHANNEL_CHOICES },
      { type: "select", name: "payment_status", label: "Trạng thái thanh toán", options: PAYMENT_STATUS_CHOICES },
      { type: "date_range", name: "ordered_at", label: "Ngày đặt hàng", presets: true },
    ],
    advanced_filters: [
      { name: "code", label: "Mã đơn hàng", kind: "text" },
      { name: "customer.name", label: "Khách hàng", kind: "text" },
      { name: "channel", label: "Kênh bán", kind: "select", options: CHANNEL_CHOICES },
      { name: "status", label: "Trạng thái", kind: "select", options: ORDER_STATUS_CHOICES },
      { name: "total_amount", label: "Thành tiền", kind: "money", currency: "VND" },
      { name: "ordered_at", label: "Ngày đặt hàng", kind: "date" },
    ],
    actions: [
      { type: "view" },
      { type: "edit" },
      {
        type: "custom",
        name: "xac-nhan-don",
        label: "Xác nhận đơn",
        icon: "check",
        color: "info",
        confirm: {
          kind: "confirm",
          title: "Xác nhận đơn hàng này để chuyển sang đóng gói?",
          description: "Nhân viên kho sẽ nhận phiếu soạn hàng ngay sau khi đơn được xác nhận.",
          confirm_label: "Xác nhận đơn",
        },
      },
      {
        type: "custom",
        name: "chuyen-dong-goi",
        label: "Bàn giao giao hàng",
        icon: "send",
        color: "info",
        fields: [
          {
            type: "text",
            name: "note",
            label: "Ghi chú bàn giao vận chuyển",
            required: true,
            default: "Đã niêm phong kiện hàng và bàn giao đối tác giao nhận.",
            max_length: 200,
          },
        ],
      },
      {
        type: "custom",
        name: "hoan-tat-don",
        label: "Hoàn tất đơn hàng",
        icon: "check",
        color: "success",
        confirm: {
          kind: "confirm",
          title: "Đánh dấu đơn hàng đã giao thành công và thu đủ tiền?",
          confirm_label: "Hoàn tất đơn",
        },
      },
      {
        type: "custom",
        name: "huy-don",
        label: "Huỷ đơn hàng",
        icon: "warning",
        color: "danger",
        confirm: {
          kind: "reason",
          title: "Huỷ đơn hàng này?",
          description: "Vui lòng nhập lý do huỷ đơn để lưu lịch sử chăm sóc khách hàng.",
          confirm_label: "Xác nhận huỷ",
          min_reason: 8,
        },
      },
      {
        type: "custom",
        name: "hoan-tien-don",
        label: "Ghi nhận hoàn tiền",
        icon: "coins",
        color: "warning",
        confirm: {
          kind: "reason",
          title: "Hoàn tiền cho đơn hàng đã hoàn tất?",
          description: "Ghi rõ tình trạng hàng đổi trả và lý do hoàn tiền.",
          confirm_label: "Xác nhận hoàn tiền",
          min_reason: 8,
        },
      },
      { type: "delete" },
      { type: "restore" },
      { type: "force_delete" },
    ],
    bulk_actions: [
      {
        type: "custom",
        name: "xac-nhan-hang-loat",
        label: "Xác nhận các đơn đang chờ",
        icon: "check",
        color: "info",
        confirm: {
          kind: "confirm",
          title: "Chuyển toàn bộ đơn đang chờ xác nhận sang đóng gói?",
          confirm_label: "Xác nhận hàng loạt",
        },
      },
      { type: "bulk_delete" },
      { type: "bulk_restore" },
      { type: "bulk_force_delete" },
    ],
    empty_state: {
      title: "Chưa có đơn hàng nào",
      description: "Tạo đơn hàng mới tại quầy hoặc ghi nhận đơn đặt trực tuyến.",
    },
  },
  headerActions: [
    {
      type: "custom",
      name: "xac-nhan-don",
      label: "Xác nhận đơn",
      icon: "check",
      color: "info",
      confirm: { kind: "confirm", title: "Xác nhận đơn hàng này?", confirm_label: "Xác nhận" },
    },
    {
      type: "custom",
      name: "hoan-tat-don",
      label: "Hoàn tất đơn",
      icon: "check",
      color: "success",
      confirm: { kind: "confirm", title: "Đánh dấu đơn hàng hoàn tất?", confirm_label: "Hoàn tất" },
    },
    {
      type: "custom",
      name: "huy-don",
      label: "Huỷ đơn",
      icon: "warning",
      color: "danger",
      confirm: { kind: "reason", title: "Huỷ đơn hàng này?", min_reason: 8, confirm_label: "Xác nhận huỷ" },
    },
  ],
  actions: {
    "xac-nhan-don": ({ record, updateRecord }) => {
      if (record) updateRecord("don-hang", record._key, { status: "dang_dong_goi" });
      return { notification: { status: "success", title: "Đã xác nhận đơn và chuyển sang đóng gói" } };
    },
    "chuyen-dong-goi": ({ record, data, updateRecord }) => {
      const note = typeof data.note === "string" && data.note.trim() ? data.note.trim() : "Đã bàn giao vận chuyển.";
      if (record) updateRecord("don-hang", record._key, { status: "dang_giao", note });
      return { notification: { status: "info", title: "Đã chuyển đơn sang trạng thái đang giao hàng" } };
    },
    "hoan-tat-don": ({ record, updateRecord }) => {
      if (record) updateRecord("don-hang", record._key, { status: "hoan_tat", payment_status: "da_thu" });
      return { notification: { status: "success", title: "Đã hoàn tất đơn hàng và ghi nhận doanh thu" } };
    },
    "huy-don": ({ record, reason, updateRecord }) => {
      if (record) {
        updateRecord("don-hang", record._key, {
          status: "da_huy",
          payment_status: "chua_thu",
          cancel_reason: reason ?? "Khách yêu cầu huỷ đơn.",
        });
      }
      return { notification: { status: "warning", title: "Đã huỷ đơn hàng" } };
    },
    "hoan-tien-don": ({ record, reason, updateRecord }) => {
      if (record) {
        updateRecord("don-hang", record._key, {
          status: "hoan_tien",
          payment_status: "da_hoan_tien",
          cancel_reason: reason ?? "Khách đổi trả hàng hoá.",
        });
      }
      return { notification: { status: "warning", title: "Đã ghi nhận hoàn tiền cho khách hàng" } };
    },
    "xac-nhan-hang-loat": ({ records, updateRecord }) => {
      let count = 0;
      for (const rec of records ?? []) {
        if (rec.status === "cho_xac_nhan") {
          updateRecord("don-hang", rec._key, { status: "dang_dong_goi" });
          count += 1;
        }
      }
      return { notification: { status: "success", title: `Đã xác nhận ${count} đơn hàng` } };
    },
  },
  form: {
    columns: 2,
    sections: [],
    tabs: [
      {
        id: "thong-tin-don",
        label: "Khách hàng và kênh bán",
        icon: "users",
        sections: [
          {
            title: "Thông tin tiếp nhận đơn hàng",
            columns: 2,
            fields: [
              { type: "text", name: "code", label: "Mã đơn hàng", required: true, mono: true, default: "DH-4200", max_length: 24 },
              { type: "select", name: "customer_id", label: "Khách hàng", required: true, searchable: true, placeholder: "Chọn khách hàng" },
              { type: "datetime", name: "ordered_at", label: "Thời điểm đặt hàng", required: true },
              {
                type: "select",
                name: "status",
                label: "Trạng thái đơn",
                required: true,
                default: "cho_xac_nhan",
                options: ORDER_STATUS_CHOICES,
              },
              {
                type: "radio",
                name: "channel",
                label: "Kênh bán hàng",
                required: true,
                default: "tai_quay",
                buttons: true,
                span: "full",
                keep_on_create_another: true,
                options: [
                  { value: "tai_quay", label: "Tại quầy", icon: "card", color: "success" },
                  { value: "truc_tuyen", label: "Đặt trực tuyến", icon: "globe", color: "info" },
                  { value: "dien_thoai", label: "Qua điện thoại", icon: "chat", color: "neutral" },
                ],
              },
              {
                type: "text",
                name: "shipping_address",
                label: "Địa chỉ giao hàng",
                span: "full",
                max_length: 220,
                visible_when: { field: "channel", op: "neq", value: "tai_quay" },
              },
              {
                type: "textarea",
                name: "cancel_reason",
                label: "Lý do huỷ hoặc hoàn tiền",
                span: "full",
                rows: 2,
                visible_when: { field: "status", op: "in", values: ["da_huy", "hoan_tien"] },
              },
            ],
          },
        ],
      },
      {
        id: "chi-tiet-hang-va-tien",
        label: "Sản phẩm và thanh toán",
        icon: "coins",
        sections: [
          {
            title: "Danh sách sản phẩm trong đơn",
            columns: 2,
            fields: [
              {
                type: "repeater",
                name: "items",
                label: "Các dòng sản phẩm",
                span: "full",
                required: true,
                min_items: 1,
                max_items: 20,
                columns: 4,
                reorderable: true,
                cloneable: true,
                item_key: "item_id",
                item_label: "product_name",
                add_label: "Thêm sản phẩm",
                fields: [
                  { type: "text", name: "product_name", label: "Tên sản phẩm", required: true, span: 2 },
                  { type: "number", name: "quantity", label: "Số lượng", required: true, min: 1, max: 200, default: 1 },
                  { type: "money", name: "unit_price", label: "Đơn giá", required: true, currency: "VND", min: 0, default: 150_000 },
                ],
              },
              {
                type: "select",
                name: "promotion_id",
                label: "Mã khuyến mãi áp dụng",
                searchable: true,
                options_from_server: true,
                placeholder: "Không áp dụng khuyến mãi",
              },
              {
                type: "money",
                name: "shipping_fee",
                label: "Phí giao hàng",
                currency: "VND",
                min: 0,
                default: 0,
                visible_when: { field: "channel", op: "neq", value: "tai_quay" },
              },
              {
                type: "select",
                name: "payment_method",
                label: "Phương thức thanh toán",
                required: true,
                default: "tien_mat",
                options: PAYMENT_METHOD_CHOICES,
              },
              {
                type: "select",
                name: "payment_status",
                label: "Trạng thái thanh toán",
                required: true,
                default: "chua_thu",
                options: PAYMENT_STATUS_CHOICES,
              },
              { type: "textarea", name: "note", label: "Ghi chú đơn hàng", span: "full", rows: 2, max_length: 260 },
            ],
          },
        ],
      },
    ],
  },
  infolistEntryVisible: (entryName, record) => {
    if (entryName === "promotion.code") return Boolean(record.promotion_id);
    if (entryName === "shipping_fee") return Number(record.shipping_fee ?? 0) > 0;
    return true;
  },
  quickViewInfolist: {
    columns: 1,
    sections: [
      {
        title: "Tóm tắt đơn hàng",
        columns: 1,
        entries: [
          { type: "text", name: "code", label: "Mã đơn hàng", mono: true, copyable: true },
          { type: "badge", name: "status", label: "Trạng thái", options: ORDER_STATUS_BADGES },
          { type: "text", name: "customer.name", label: "Khách hàng" },
          { type: "badge", name: "channel", label: "Kênh bán", options: CHANNEL_BADGES },
          { type: "date", name: "ordered_at", label: "Thời điểm đặt", format: "datetime" },
          { type: "badge", name: "payment_status", label: "Thu tiền", options: PAYMENT_STATUS_BADGES },
          { type: "money", name: "discount_amount", label: "Tiền giảm khuyến mãi", currency: "VND" },
          { type: "money", name: "total_amount", label: "Tổng thanh toán", currency: "VND", in_words: true },
        ],
      },
    ],
  },
  infolist: {
    columns: 2,
    sections: [
      {
        title: "Chi tiết đơn hàng",
        columns: 2,
        entries: [
          { type: "text", name: "code", label: "Mã đơn hàng", mono: true, copyable: true },
          { type: "badge", name: "status", label: "Trạng thái", options: ORDER_STATUS_BADGES },
          { type: "text", name: "customer.name", label: "Khách hàng" },
          { type: "badge", name: "channel", label: "Kênh bán hàng", options: CHANNEL_BADGES },
          { type: "date", name: "ordered_at", label: "Thời điểm đặt", format: "datetime" },
          { type: "number", name: "item_count", label: "Số dòng sản phẩm", suffix: "món" },
          { type: "text", name: "shipping_address", label: "Địa chỉ giao hàng", span: "full" },
          { type: "text", name: "note", label: "Ghi chú giao nhận", span: "full" },
        ],
      },
      {
        title: "Tổng hợp thanh toán",
        aside: true,
        entries: [
          { type: "badge", name: "payment_status", label: "Tình trạng thu tiền", options: PAYMENT_STATUS_BADGES },
          { type: "text", name: "promotion.code", label: "Mã khuyến mãi", mono: true, placeholder: "Chưa áp dụng" },
          { type: "money", name: "subtotal", label: "Tạm tính tiền hàng", currency: "VND" },
          { type: "money", name: "discount_amount", label: "Tiền giảm khuyến mãi", currency: "VND" },
          { type: "money", name: "shipping_fee", label: "Phí giao hàng", currency: "VND" },
          { type: "money", name: "total_amount", label: "Tổng thanh toán", currency: "VND", in_words: true },
        ],
      },
    ],
  },
  relations: [
    {
      fieldOnParent: "product_ids",
      hiddenOnEdit: true,
      schema: {
        name: "san-pham-trong-don",
        kind: "belongs_to_many",
        title: "Sản phẩm trong đơn hàng",
        icon: "cube",
        resource: { slug: "san-pham", label: "Sản phẩm", singular_label: "sản phẩm" },
        can: { create: false, attach: false, detach: false },
        table: {
          columns: [
            { type: "text", name: "code", label: "Mã sản phẩm", mono: true },
            { type: "text", name: "name", label: "Tên sản phẩm", searchable: true },
            { type: "text", name: "unit", label: "Đơn vị" },
            { type: "money", name: "sale_price", label: "Giá bán lẻ", currency: "VND" },
            { type: "number", name: "stock_qty", label: "Tồn quầy" },
          ],
        },
      },
    },
  ],
};
