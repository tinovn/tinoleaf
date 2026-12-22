// Primary resource `lop-hoc` (Lớp học) for `dao-tao`.
import { addDays } from "../../data";
import type { DemoResourceSpec } from "../types";
import {
  ATTENDANCE_STATUS_BADGES,
  CLASS_STATUS_BADGES,
  CLASS_STATUS_CHOICES,
  PROGRAM_BADGES,
  PROGRAM_CHOICES,
  STUDENT_TUITION_BADGES,
} from "./shared";

export const lopHocResource: DemoResourceSpec = {
  slug: "lop-hoc",
  label: "Lớp học",
  singularLabel: "lớp học",
  icon: "blocks",
  titleField: "display_title",
  subtitleField: "code",
  conflictCheck: true,
  createAnother: true,
  beforeSave: (data, { current }) => {
    const code = String(data.code ?? current?.code ?? "LH");
    const name = String(data.name ?? current?.name ?? "");
    return {
      ...data,
      display_title: name ? `${code} · ${name}` : code,
    };
  },
  belongsTo: {
    "teacher.name": { resource: "giao-vien", foreignKey: "teacher_id", titleField: "full_name" },
    teacher_id: { resource: "giao-vien", titleField: "full_name" },
  },
  dependentOptions: {
    teacher_id: (req, db) => {
      const program = typeof req.form.program === "string" ? req.form.program : "";
      return db
        .records("giao-vien")
        .filter((t) => Boolean(t.active) && (!program || t.specialty === program))
        .map((t) => ({ value: t._key, label: String(t.full_name ?? t._key) }));
    },
  },
  validate: (input) => {
    const start = typeof input.start_date === "string" ? input.start_date : "";
    const end = typeof input.end_date === "string" ? input.end_date : "";
    if (start && end && end <= start) {
      return { end_date: ["Ngày kết thúc khoá học phải sau ngày khai giảng."] };
    }
    return undefined;
  },
  canRecord: (record) => {
    const status = String(record.status ?? "");
    return {
      update: true,
      delete: status !== "dang_hoc",
      view: true,
      actions: {
        "khai-giang-lop": status === "tuyen_sinh",
        "ket-thuc-khoa": status === "dang_hoc",
        "tam-dung-lop": status === "tuyen_sinh" || status === "dang_hoc",
      },
    };
  },
  tabFilter: {
    "tuyen-sinh": (r) => r.status === "tuyen_sinh",
    "dang-hoc": (r) => r.status === "dang_hoc",
    "khai-giang-tuan-nay": (r, db) => {
      const d = String(r.start_date ?? "");
      return d >= db.anchorDate && d <= addDays(db.anchorDate, 7);
    },
    "da-ket-thuc": (r) => r.status === "hoan_thanh",
  },
  listKpis: {
    spec: {
      items: [
        { id: "dt-kpi-open", label: "Đang tuyển sinh", format: "number", icon: "flag", color: "warning", filter_tab: "tuyen-sinh" },
        { id: "dt-kpi-active", label: "Lớp đang giảng dạy", format: "number", icon: "blocks", color: "info", filter_tab: "dang-hoc" },
        { id: "dt-kpi-students", label: "Tổng học viên ghi danh", format: "number", icon: "users", color: "success" },
        { id: "dt-kpi-avg-fee", label: "Học phí bình quân khoá", format: "money", currency: "VND", icon: "coins", color: "info" },
      ],
      charts_label: "Xem biểu đồ phân bổ lớp học",
    },
    charts: [
      {
        type: "chart",
        schema: {
          type: "chart",
          id: "dt-list-chart-status",
          title: "Lớp học theo trạng thái",
          variant: "donut",
          format: "number",
        },
        compute: ({ db }) => {
          const all = db.records("lop-hoc");
          return {
            labels: CLASS_STATUS_BADGES.map((b) => b.label),
            series: [{ name: "Số lớp", values: CLASS_STATUS_BADGES.map((b) => all.filter((r) => r.status === b.value).length) }],
          };
        },
      },
    ],
    compute: (db) => {
      const all = db.records("lop-hoc");
      const openCount = all.filter((r) => r.status === "tuyen_sinh").length;
      const activeCount = all.filter((r) => r.status === "dang_hoc").length;
      const totalStudents = all.reduce((s, r) => s + Number(r.enrolled_count ?? 0), 0);
      const avgFee = all.length > 0 ? Math.round(all.reduce((s, r) => s + Number(r.tuition_fee ?? 0), 0) / all.length) : 0;
      return [
        { id: "dt-kpi-open", value: openCount, note: "Nhấp để lọc lớp tuyển sinh" },
        { id: "dt-kpi-active", value: activeCount, note: "Nhấp để lọc lớp đang học" },
        { id: "dt-kpi-students", value: totalStudents, note: "Khớp tổng sĩ số toàn bộ lớp" },
        { id: "dt-kpi-avg-fee", value: avgFee, note: "Tính trên toàn bộ khoá học" },
      ];
    },
  },
  quickViewInfolist: {
    columns: 1,
    sections: [
      {
        title: "Tóm tắt lớp học",
        columns: 1,
        entries: [
          { type: "text", name: "code", label: "Mã lớp", mono: true, copyable: true },
          { type: "badge", name: "status", label: "Trạng thái", options: CLASS_STATUS_BADGES },
          { type: "badge", name: "program", label: "Bộ môn", options: PROGRAM_BADGES },
          { type: "text", name: "teacher.name", label: "Giáo viên phụ trách" },
          { type: "text", name: "room", label: "Phòng học" },
          { type: "text", name: "schedule_text", label: "Lịch học hằng tuần" },
          { type: "date", name: "start_date", label: "Ngày khai giảng", format: "date", lunar: true },
          { type: "number", name: "enrolled_count", label: "Sĩ số hiện tại", suffix: "học viên" },
          { type: "money", name: "tuition_fee", label: "Học phí trọn khoá", currency: "VND" },
        ],
      },
    ],
  },
  table: {
    quick_view: true,
    soft_deletes: true,
    per_page: 25,
    default_sort: { column: "code", direction: "asc" },
    customizable: {
      locked_columns: ["code", "name"],
      default_density: "default",
    },
    csv_export: { filename: "danh-sach-lop-hoc.csv", max_rows: 2000 },
    tabs: [
      { slug: "tat-ca", label: "Tất cả", is_all: true, badge: true },
      { slug: "tuyen-sinh", label: "Tuyển sinh", icon: "flag", badge: true, badge_color: "warning" },
      { slug: "dang-hoc", label: "Đang giảng dạy", icon: "blocks", badge: true, badge_color: "info" },
      { slug: "khai-giang-tuan-nay", label: "Khai giảng tuần này", icon: "calendar", badge: true, badge_color: "success" },
      { slug: "da-ket-thuc", label: "Đã kết thúc", icon: "check", badge: true, badge_color: "neutral" },
    ],
    default_tab: "tat-ca",
    columns: [
      { type: "text", name: "code", label: "Mã lớp", mono: true, searchable: true, sortable: true },
      { type: "text", name: "name", label: "Tên lớp học", description: "teacher.name", limit: 28, searchable: true, sortable: true },
      { type: "badge", name: "program", label: "Bộ môn", sortable: true, options: PROGRAM_BADGES, hide_below: "md" },
      { type: "number", name: "enrolled_count", label: "Sĩ số", suffix: "học viên", sortable: true, summaries: ["sum", "avg"] },
      {
        type: "money",
        name: "tuition_fee",
        label: "Học phí",
        currency: "VND",
        sortable: true,
        summaries: ["sum", "avg"],
        editable: { kind: "money", min: 500_000, max: 50_000_000 },
      },
      {
        type: "badge",
        name: "status",
        label: "Trạng thái",
        sortable: true,
        options: CLASS_STATUS_BADGES,
        editable: {
          kind: "select",
          required: true,
          options: [CLASS_STATUS_CHOICES[0]!, ...CLASS_STATUS_CHOICES.slice(1)],
        },
      },
    ],
    filters: [
      { type: "select", name: "status", label: "Trạng thái lớp", display: "chips", options: CLASS_STATUS_CHOICES },
      { type: "select", name: "program", label: "Chương trình", options: PROGRAM_CHOICES },
      { type: "select", name: "teacher_id", label: "Giáo viên", searchable: true },
      { type: "date_range", name: "start_date", label: "Ngày khai giảng", presets: true },
    ],
    advanced_filters: [
      { name: "code", label: "Mã lớp", kind: "text" },
      { name: "name", label: "Tên lớp học", kind: "text" },
      { name: "program", label: "Chương trình", kind: "select", options: [PROGRAM_CHOICES[0]!, ...PROGRAM_CHOICES.slice(1)] },
      { name: "tuition_fee", label: "Học phí", kind: "money", currency: "VND" },
      { name: "enrolled_count", label: "Sĩ số", kind: "number" },
      { name: "start_date", label: "Ngày khai giảng", kind: "date" },
    ],
    actions: [
      { type: "view" },
      { type: "edit" },
      {
        type: "custom",
        name: "khai-giang-lop",
        label: "Khai giảng lớp",
        icon: "flag",
        color: "info",
        fields: [
          { type: "text", name: "room", label: "Phòng học cố định", required: true, default: "Phòng A101", max_length: 40 },
        ],
      },
      {
        type: "custom",
        name: "ket-thuc-khoa",
        label: "Kết thúc khoá học",
        icon: "check",
        color: "success",
        confirm: {
          kind: "confirm",
          title: "Xác nhận kết thúc khoá học này?",
          description: "Lớp sẽ chuyển sang trạng thái Đã kết thúc để giáo vụ tổng kết bảng điểm và chứng nhận.",
          confirm_label: "Kết thúc khoá",
        },
      },
      {
        type: "custom",
        name: "tam-dung-lop",
        label: "Tạm dừng lớp",
        icon: "warning",
        color: "danger",
        confirm: {
          kind: "reason",
          title: "Tạm dừng giảng dạy lớp này?",
          description: "Ghi rõ lý do để bộ phận giáo vụ thông báo lịch học bù cho học viên.",
          confirm_label: "Xác nhận tạm dừng",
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
        name: "khai-giang-hang-loat",
        label: "Khai giảng các lớp đã chọn",
        icon: "flag",
        color: "info",
        confirm: {
          kind: "confirm",
          title: "Chuyển các lớp đang tuyển sinh đã chọn sang Đang giảng dạy?",
          confirm_label: "Khai giảng ngay",
        },
      },
      { type: "bulk_delete" },
      { type: "bulk_restore" },
      { type: "bulk_force_delete" },
    ],
    empty_state: {
      title: "Chưa có lớp học nào phù hợp",
      description: "Mở lớp học mới để bắt đầu tiếp nhận ghi danh và phân công giáo viên.",
    },
  },
  headerActions: [
    {
      type: "custom",
      name: "khai-giang-lop",
      label: "Khai giảng lớp",
      icon: "flag",
      color: "info",
      fields: [{ type: "text", name: "room", label: "Phòng học cố định", required: true, default: "Phòng A101", max_length: 40 }],
    },
    {
      type: "custom",
      name: "ket-thuc-khoa",
      label: "Kết thúc khoá học",
      icon: "check",
      color: "success",
      confirm: { kind: "confirm", title: "Xác nhận kết thúc khoá học này?", confirm_label: "Kết thúc khoá" },
    },
  ],
  actions: {
    "khai-giang-lop": ({ record, data, updateRecord }) => {
      const room = typeof data.room === "string" && data.room.trim() ? data.room.trim() : "Phòng A101";
      if (record) updateRecord("lop-hoc", record._key, { status: "dang_hoc", room });
      return { notification: { status: "success", title: `Đã khai giảng lớp tại ${room}` } };
    },
    "ket-thuc-khoa": ({ record, updateRecord }) => {
      if (record) updateRecord("lop-hoc", record._key, { status: "hoan_thanh" });
      return { notification: { status: "success", title: "Đã chuyển lớp sang trạng thái hoàn thành" } };
    },
    "tam-dung-lop": ({ record, reason, updateRecord }) => {
      if (record) updateRecord("lop-hoc", record._key, { status: "tam_dung", pause_reason: reason ?? "Tạm hoãn theo lịch trung tâm." });
      return { notification: { status: "warning", title: "Đã tạm dừng lớp học" } };
    },
    "khai-giang-hang-loat": ({ records, updateRecord }) => {
      let count = 0;
      for (const rec of records ?? []) {
        if (rec.status === "tuyen_sinh") {
          updateRecord("lop-hoc", rec._key, { status: "dang_hoc" });
          count += 1;
        }
      }
      return { notification: { status: "success", title: `Đã khai giảng ${count} lớp học` } };
    },
  },
  form: {
    columns: 2,
    sections: [],
    tabs: [
      {
        id: "thong-tin-lop",
        label: "Thông tin lớp học",
        icon: "blocks",
        sections: [
          {
            title: "Chương trình và giáo viên phụ trách",
            columns: 2,
            fields: [
              { type: "text", name: "code", label: "Mã lớp học", required: true, mono: true, default: "LH-200", max_length: 24 },
              { type: "text", name: "name", label: "Tên lớp học", required: true, max_length: 140 },
              {
                type: "select",
                name: "program",
                label: "Chương trình đào tạo",
                required: true,
                default: "tieng_anh",
                options: PROGRAM_CHOICES,
                keep_on_create_another: true,
              },
              {
                type: "select",
                name: "teacher_id",
                label: "Giáo viên phụ trách",
                required: true,
                searchable: true,
                options_from_server: true,
                depends_on: ["program"],
                keep_on_create_another: true,
              },
              {
                type: "radio",
                name: "delivery_mode",
                label: "Hình thức học",
                required: true,
                default: "truc_tiep",
                buttons: true,
                span: "full",
                options: [
                  { value: "truc_tiep", label: "Học trực tiếp tại lớp", icon: "users", color: "info" },
                  { value: "truc_tuyen", label: "Học trực tuyến", icon: "globe", color: "success" },
                  { value: "ket_hop", label: "Kết hợp trực tiếp và trực tuyến", icon: "layers", color: "neutral" },
                ],
              },
              { type: "text", name: "room", label: "Phòng học", required: true, default: "Phòng A101", max_length: 60 },
              { type: "text", name: "schedule_text", label: "Lịch học hằng tuần", required: true, default: "Thứ Hai, Thứ Tư, Thứ Sáu (18:30 - 20:30)", max_length: 120 },
              {
                type: "text",
                name: "meeting_link",
                label: "Đường dẫn lớp học trực tuyến",
                span: "full",
                placeholder: "https://hoc.trungtam.example.com/phong-hoc",
                visible_when: { field: "delivery_mode", op: "neq", value: "truc_tiep" },
              },
            ],
          },
        ],
      },
      {
        id: "lich-va-hoc-phi",
        label: "Lịch khai giảng và học phí",
        icon: "coins",
        sections: [
          {
            title: "Thời gian, sĩ số và học phí",
            columns: 2,
            fields: [
              { type: "date", name: "start_date", label: "Ngày khai giảng", required: true, lunar: true },
              { type: "date", name: "end_date", label: "Ngày kết thúc dự kiến", required: true },
              { type: "number", name: "capacity", label: "Sĩ số tối đa", required: true, min: 4, max: 60, default: 20, suffix: "học viên" },
              { type: "money", name: "tuition_fee", label: "Học phí trọn khoá", required: true, currency: "VND", min: 500_000, default: 4_800_000, in_words: true },
              { type: "select", name: "status", label: "Trạng thái lớp", required: true, default: "tuyen_sinh", options: CLASS_STATUS_CHOICES },
              {
                type: "textarea",
                name: "pause_reason",
                label: "Lý do tạm dừng",
                span: "full",
                rows: 2,
                visible_when: { field: "status", op: "eq", value: "tam_dung" },
              },
              { type: "textarea", name: "syllabus_summary", label: "Tóm tắt nội dung giảng dạy", span: "full", rows: 3, max_length: 300 },
            ],
          },
        ],
      },
    ],
  },
  infolist: {
    columns: 2,
    sections: [
      {
        title: "Hồ sơ lớp học",
        columns: 2,
        entries: [
          { type: "text", name: "code", label: "Mã lớp", mono: true, copyable: true },
          { type: "badge", name: "status", label: "Trạng thái", options: CLASS_STATUS_BADGES },
          { type: "text", name: "name", label: "Tên lớp học", span: "full" },
          { type: "badge", name: "program", label: "Chương trình đào tạo", options: PROGRAM_BADGES },
          { type: "text", name: "teacher.name", label: "Giáo viên phụ trách" },
          { type: "text", name: "room", label: "Phòng học" },
          { type: "text", name: "schedule_text", label: "Lịch học hằng tuần" },
          { type: "date", name: "start_date", label: "Ngày khai giảng", format: "date", lunar: true },
          { type: "date", name: "end_date", label: "Ngày kết thúc", format: "date" },
          { type: "text", name: "syllabus_summary", label: "Nội dung giảng dạy", span: "full" },
        ],
      },
      {
        title: "Sĩ số và học phí",
        aside: true,
        entries: [
          { type: "number", name: "enrolled_count", label: "Học viên đã ghi danh", suffix: "học viên" },
          { type: "number", name: "capacity", label: "Sĩ số tối đa", suffix: "học viên" },
          { type: "money", name: "tuition_fee", label: "Học phí trọn khoá", currency: "VND", in_words: true },
          {
            type: "badge",
            name: "delivery_mode",
            label: "Hình thức học",
            options: [
              { value: "truc_tiep", label: "Học trực tiếp tại lớp", color: "info" },
              { value: "truc_tuyen", label: "Học trực tuyến", color: "success" },
              { value: "ket_hop", label: "Kết hợp trực tiếp và trực tuyến", color: "neutral" },
            ],
          },
        ],
      },
    ],
  },
  relations: [
    {
      foreignKey: "class_id",
      schema: {
        name: "danh-sach-hoc-vien",
        kind: "has_many",
        title: "Học viên đang theo học trong lớp",
        icon: "users",
        resource: { slug: "hoc-vien", label: "Học viên", singular_label: "học viên" },
        can: { create: false, attach: false, detach: false },
        table: {
          columns: [
            { type: "text", name: "code", label: "Mã học viên", mono: true, sortable: true },
            { type: "text", name: "full_name", label: "Họ và tên", searchable: true, sortable: true },
            { type: "number", name: "attendance_rate", label: "Chuyên cần", suffix: "%" },
            { type: "badge", name: "tuition_status", label: "Học phí", options: STUDENT_TUITION_BADGES },
          ],
        },
      },
    },
    {
      foreignKey: "class_id",
      schema: {
        name: "lich-su-diem-danh",
        kind: "has_many",
        title: "Ghi nhận điểm danh các buổi học",
        icon: "check",
        resource: { slug: "diem-danh", label: "Điểm danh", singular_label: "lượt điểm danh" },
        can: { create: false, attach: false, detach: false },
        table: {
          columns: [
            { type: "text", name: "code", label: "Mã phiếu", mono: true },
            { type: "text", name: "student.name", label: "Học viên" },
            { type: "date", name: "session_date", label: "Ngày học", format: "date", sortable: true },
            { type: "badge", name: "status", label: "Trạng thái", options: ATTENDANCE_STATUS_BADGES },
          ],
        },
      },
    },
  ],
};
