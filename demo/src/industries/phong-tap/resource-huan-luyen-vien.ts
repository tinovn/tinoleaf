// Resource `huan-luyen-vien` (Huấn luyện viên) for `phong-tap`.
import type { DemoResourceSpec } from "../types";
import { CLASS_BOOKING_STATUS_BADGES, DISCIPLINE_BADGES, DISCIPLINE_CHOICES, MEMBER_STATUS_BADGES } from "./shared";

export const huanLuyenVienResource: DemoResourceSpec = {
  slug: "huan-luyen-vien",
  label: "Huấn luyện viên",
  singularLabel: "huấn luyện viên",
  icon: "user",
  titleField: "full_name",
  subtitleField: "code",
  rowMedia: (record) => ({
    avatar: typeof record.avatar === "string" && record.avatar.startsWith("/") ? record.avatar : "/demo/media/avatar-1.svg",
  }),
  table: {
    per_page: 25,
    default_sort: { column: "code", direction: "asc" },
    columns: [
      { type: "image", name: "avatar", label: "Ảnh", rounded: "full" },
      { type: "text", name: "code", label: "Mã nhân sự", mono: true, searchable: true, sortable: true },
      { type: "text", name: "full_name", label: "Họ và tên", description: "certification", searchable: true, sortable: true },
      { type: "badge", name: "specialty", label: "Chuyên môn", sortable: true, options: DISCIPLINE_BADGES },
      { type: "number", name: "active_members", label: "Hội viên theo kèm", suffix: "hội viên", sortable: true, summaries: ["sum", "avg"] },
      { type: "money", name: "session_fee", label: "Phí mỗi buổi kèm", currency: "VND", sortable: true, hide_below: "md" },
      { type: "toggle", name: "active", label: "Đang nhận lịch", sortable: true },
    ],
    filters: [
      { type: "select", name: "specialty", label: "Chuyên môn", options: DISCIPLINE_CHOICES },
      { type: "ternary", name: "active", label: "Nhận lịch mới", true_label: "Đang nhận lịch", false_label: "Tạm nghỉ" },
    ],
    actions: [{ type: "view" }, { type: "edit" }],
  },
  form: {
    columns: 2,
    sections: [
      {
        title: "Hồ sơ huấn luyện viên",
        columns: 2,
        fields: [
          { type: "text", name: "code", label: "Mã huấn luyện viên", required: true, mono: true, default: "HL-099" },
          { type: "text", name: "full_name", label: "Họ và tên", required: true, max_length: 120 },
          { type: "select", name: "specialty", label: "Chuyên môn chính", required: true, options: DISCIPLINE_CHOICES },
          { type: "text", name: "certification", label: "Chứng chỉ chuyên môn", required: true, max_length: 140 },
          { type: "number", name: "experience_years", label: "Số năm kinh nghiệm", required: true, min: 1, max: 30, suffix: "năm" },
          { type: "money", name: "session_fee", label: "Phí mỗi buổi kèm riêng", required: true, currency: "VND", min: 200_000 },
          { type: "text", name: "phone", label: "Số điện thoại", required: true, input: "tel", vn_format: "phone" },
          { type: "text", name: "email", label: "Thư điện tử", required: true, input: "email" },
          { type: "toggle", name: "active", label: "Đang mở nhận hội viên mới", default: true },
          { type: "textarea", name: "bio", label: "Giới thiệu phương pháp huấn luyện", span: "full", rows: 3 },
        ],
      },
    ],
  },
  infolist: {
    columns: 2,
    sections: [
      {
        title: "Thông tin huấn luyện viên",
        columns: 2,
        entries: [
          { type: "image", name: "avatar", label: "Ảnh chân dung" },
          { type: "text", name: "code", label: "Mã huấn luyện viên", mono: true },
          { type: "text", name: "full_name", label: "Họ và tên" },
          { type: "badge", name: "specialty", label: "Chuyên môn chính", options: DISCIPLINE_BADGES },
          { type: "text", name: "certification", label: "Chứng chỉ chuyên môn", span: "full" },
          { type: "number", name: "experience_years", label: "Kinh nghiệm", suffix: "năm" },
          { type: "money", name: "session_fee", label: "Phí mỗi buổi kèm riêng", currency: "VND" },
          { type: "number", name: "active_members", label: "Hội viên đang phụ trách", suffix: "hội viên" },
          { type: "text", name: "phone", label: "Số điện thoại", copyable: true },
          { type: "text", name: "email", label: "Thư điện tử", copyable: true },
          { type: "text", name: "bio", label: "Giới thiệu", span: "full" },
        ],
      },
    ],
  },
  relations: [
    {
      foreignKey: "trainer_id",
      schema: {
        name: "lop-dang-day",
        kind: "has_many",
        title: "Lớp tập nhóm phụ trách",
        icon: "calendar",
        resource: { slug: "lop-tap", label: "Lớp tập", singular_label: "lớp tập" },
        can: { create: false, attach: false, detach: false },
        table: {
          columns: [
            { type: "text", name: "code", label: "Mã lớp", mono: true },
            { type: "text", name: "name", label: "Tên lớp tập" },
            { type: "text", name: "schedule_label", label: "Lịch tập" },
            { type: "badge", name: "status", label: "Trạng thái", options: CLASS_BOOKING_STATUS_BADGES },
          ],
        },
      },
    },
    {
      foreignKey: "trainer_id",
      schema: {
        name: "hoi-vien-dong-hanh",
        kind: "has_many",
        title: "Hội viên đang đồng hành",
        icon: "users",
        resource: { slug: "hoi-vien", label: "Hội viên", singular_label: "hội viên" },
        can: { create: false, attach: false, detach: false },
        table: {
          columns: [
            { type: "text", name: "code", label: "Mã hội viên", mono: true },
            { type: "text", name: "full_name", label: "Họ và tên" },
            { type: "date", name: "end_date", label: "Ngày hết hạn", format: "date" },
            { type: "badge", name: "status", label: "Trạng thái", options: MEMBER_STATUS_BADGES },
          ],
        },
      },
    },
  ],
};
