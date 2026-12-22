// Resource `hoc-phi` (Học phí) for `dao-tao` with repeater line items and exact subtotal/remaining calculation.
import type { RepeaterItem } from "@renderer/schema";
import type { DemoResourceSpec } from "../types";
import { TUITION_INVOICE_BADGES, TUITION_STATUS_CHOICES } from "./shared";

const PAYMENT_METHOD_CHOICES = [
  { value: "chuyen_khoan", label: "Chuyển khoản ngân hàng" },
  { value: "tien_mat", label: "Tiền mặt tại quầy" },
  { value: "the", label: "Quẹt thẻ thanh toán" },
];

export const hocPhiResource: DemoResourceSpec = {
  slug: "hoc-phi",
  label: "Học phí",
  singularLabel: "phiếu học phí",
  icon: "coins",
  titleField: "code",
  subtitleField: "student.name",
  belongsTo: {
    "student.name": { resource: "hoc-vien", foreignKey: "student_id", titleField: "full_name" },
    "class.name": { resource: "lop-hoc", foreignKey: "class_id", titleField: "name" },
    student_id: { resource: "hoc-vien", titleField: "full_name" },
    class_id: { resource: "lop-hoc", titleField: "name" },
  },
  rowUrls: (record, basePath) => ({
    code: `${basePath}/hoc-phi/${encodeURIComponent(record._key)}`,
    receipt_guide: "/demo/media/tai-lieu-mau.txt",
  }),
  canRecord: (record) => {
    const remaining = Number(record.remaining_amount ?? 0);
    return {
      update: true,
      delete: record.status !== "da_thu_du",
      view: true,
      actions: {
        "xac-nhan-thu-du": remaining > 0,
        "ghi-nhan-thu-dot": remaining > 0,
      },
    };
  },
  tabFilter: {
    "da-thu-du": (r) => r.status === "da_thu_du",
    "con-cong-no": (r) => Number(r.remaining_amount ?? 0) > 0,
    "qua-han": (r) => r.status === "qua_han",
  },
  beforeSave: (data, { db }) => {
    const items = Array.isArray(data.items) ? (data.items as RepeaterItem[]) : [];
    const subtotal = items.reduce((sum, it) => sum + Number(it.quantity ?? 0) * Number(it.unit_price ?? 0), 0);
    const discount = Math.max(0, Number(data.discount_amount ?? 0));
    const total = Math.max(0, subtotal - discount);
    const paid = Math.min(total, Math.max(0, Number(data.paid_amount ?? 0)));
    const remaining = Math.max(0, total - paid);
    const dueDate = String(data.due_date ?? db.anchorDate);
    let status: string;
    if (remaining === 0) status = "da_thu_du";
    else if (paid > 0) status = "thu_mot_phan";
    else if (dueDate < db.anchorDate) status = "qua_han";
    else status = "chua_thu";
    return {
      ...data,
      subtotal,
      discount_amount: discount,
      total_amount: total,
      paid_amount: paid,
      remaining_amount: remaining,
      status,
    };
  },
  table: {
    per_page: 25,
    default_sort: { column: "issued_at", direction: "desc" },
    csv_export: { filename: "phieu-thu-hoc-phi.csv", max_rows: 5000 },
    tabs: [
      { slug: "tat-ca", label: "Tất cả", is_all: true, badge: true },
      { slug: "da-thu-du", label: "Đã thu đủ", icon: "check", badge: true, badge_color: "success" },
      { slug: "con-cong-no", label: "Còn công nợ", icon: "clock", badge: true, badge_color: "warning" },
      { slug: "qua-han", label: "Quá hạn", icon: "warning", badge: true, badge_color: "danger" },
    ],
    default_tab: "tat-ca",
    columns: [
      { type: "text", name: "code", label: "Mã phiếu", mono: true, link: "page", searchable: true, sortable: true },
      { type: "text", name: "student.name", label: "Học viên", searchable: true, sortable: true },
      { type: "text", name: "class.name", label: "Lớp học", searchable: true, limit: 30, hide_below: "md" },
      { type: "date", name: "due_date", label: "Hạn đóng", format: "date", sortable: true, hide_below: "lg" },
      { type: "money", name: "total_amount", label: "Phải thu", currency: "VND", sortable: true, summaries: ["sum", "avg"] },
      { type: "money", name: "paid_amount", label: "Đã thu", currency: "VND", sortable: true, summaries: ["sum"] },
      { type: "money", name: "remaining_amount", label: "Còn nợ", currency: "VND", sortable: true, summaries: ["sum"] },
      { type: "badge", name: "status", label: "Trạng thái", sortable: true, options: TUITION_INVOICE_BADGES },
    ],
    filters: [
      { type: "select", name: "status", label: "Trạng thái thu", display: "chips", options: TUITION_STATUS_CHOICES },
      { type: "select", name: "payment_method", label: "Hình thức thu", options: PAYMENT_METHOD_CHOICES },
      { type: "date_range", name: "issued_at", label: "Ngày lập phiếu", presets: true },
    ],
    actions: [
      { type: "view" },
      { type: "edit" },
      {
        type: "custom",
        name: "xac-nhan-thu-du",
        label: "Thu đủ công nợ",
        icon: "check",
        color: "success",
        confirm: {
          kind: "confirm",
          title: "Xác nhận đã thu đủ toàn bộ học phí còn lại?",
          confirm_label: "Xác nhận thu đủ",
        },
      },
      {
        type: "custom",
        name: "ghi-nhan-thu-dot",
        label: "Thu thêm một phần",
        icon: "coins",
        color: "info",
        fields: [
          { type: "money", name: "amount", label: "Số tiền vừa thu", required: true, currency: "VND", min: 100_000, default: 1_000_000 },
          { type: "select", name: "payment_method", label: "Hình thức thanh toán", required: true, default: "chuyen_khoan", options: PAYMENT_METHOD_CHOICES },
        ],
      },
      { type: "delete" },
    ],
  },
  actions: {
    "xac-nhan-thu-du": ({ record, updateRecord }) => {
      if (record) {
        const total = Number(record.total_amount ?? 0);
        updateRecord("hoc-phi", record._key, {
          paid_amount: total,
          remaining_amount: 0,
          status: "da_thu_du",
        });
      }
      return { notification: { status: "success", title: "Đã ghi nhận thu đủ học phí" } };
    },
    "ghi-nhan-thu-dot": ({ record, data, updateRecord }) => {
      if (record) {
        const total = Number(record.total_amount ?? 0);
        const currentPaid = Number(record.paid_amount ?? 0);
        const added = Math.max(0, Number(data.amount ?? 0));
        const nextPaid = Math.min(total, currentPaid + added);
        const nextRemaining = Math.max(0, total - nextPaid);
        updateRecord("hoc-phi", record._key, {
          paid_amount: nextPaid,
          remaining_amount: nextRemaining,
          payment_method: typeof data.payment_method === "string" ? data.payment_method : String(record.payment_method ?? "chuyen_khoan"),
          status: nextRemaining === 0 ? "da_thu_du" : "thu_mot_phan",
        });
      }
      return { notification: { status: "success", title: "Đã cập nhật số tiền đã thu" } };
    },
  },
  form: {
    columns: 2,
    sections: [
      {
        title: "Thông tin phiếu học phí",
        columns: 2,
        fields: [
          { type: "text", name: "code", label: "Mã phiếu thu", required: true, mono: true, default: "HP-202699" },
          { type: "select", name: "student_id", label: "Học viên", required: true, searchable: true },
          { type: "select", name: "class_id", label: "Lớp học", required: true, searchable: true },
          { type: "datetime", name: "issued_at", label: "Thời điểm lập phiếu", required: true },
          { type: "date", name: "due_date", label: "Hạn thanh toán", required: true },
          { type: "select", name: "payment_method", label: "Phương thức thanh toán", required: true, default: "chuyen_khoan", options: PAYMENT_METHOD_CHOICES },
          {
            type: "repeater",
            name: "items",
            label: "Chi tiết các khoản thu",
            span: "full",
            required: true,
            min_items: 1,
            max_items: 10,
            columns: 4,
            reorderable: true,
            cloneable: true,
            item_key: "item_id",
            item_label: "item_name",
            add_label: "Thêm khoản thu",
            fields: [
              { type: "text", name: "item_name", label: "Nội dung khoản thu", required: true, span: 2 },
              { type: "number", name: "quantity", label: "Số lượng", required: true, min: 1, max: 20, default: 1 },
              { type: "money", name: "unit_price", label: "Đơn giá", required: true, currency: "VND", min: 0, default: 500_000 },
            ],
          },
          { type: "money", name: "discount_amount", label: "Học bổng giảm trừ", currency: "VND", min: 0, default: 0 },
          { type: "money", name: "paid_amount", label: "Số tiền đã thu", required: true, currency: "VND", min: 0, default: 0, in_words: true },
          { type: "textarea", name: "notes", label: "Ghi chú thu ngân", span: "full", rows: 2 },
        ],
      },
    ],
  },
  infolist: {
    columns: 2,
    sections: [
      {
        title: "Chi tiết phiếu thu học phí",
        columns: 2,
        entries: [
          { type: "text", name: "code", label: "Mã phiếu", mono: true, copyable: true },
          { type: "badge", name: "status", label: "Trạng thái", options: TUITION_INVOICE_BADGES },
          { type: "text", name: "student.name", label: "Học viên" },
          { type: "text", name: "class.name", label: "Lớp học" },
          { type: "date", name: "issued_at", label: "Thời điểm lập", format: "datetime" },
          { type: "date", name: "due_date", label: "Hạn đóng học phí", format: "date" },
          { type: "text", name: "notes", label: "Ghi chú", span: "full" },
        ],
      },
      {
        title: "Tổng hợp số tiền",
        aside: true,
        entries: [
          { type: "money", name: "subtotal", label: "Tổng khoản thu", currency: "VND" },
          { type: "money", name: "discount_amount", label: "Học bổng giảm trừ", currency: "VND" },
          { type: "money", name: "total_amount", label: "Thực phải thu", currency: "VND", in_words: true },
          { type: "money", name: "paid_amount", label: "Đã thanh toán", currency: "VND" },
          { type: "money", name: "remaining_amount", label: "Còn phải thu", currency: "VND" },
          { type: "text", name: "receipt_guide", label: "Mẫu biên lai xác nhận", link: "download", placeholder: "Tải biên lai mẫu" },
        ],
      },
    ],
  },
};
