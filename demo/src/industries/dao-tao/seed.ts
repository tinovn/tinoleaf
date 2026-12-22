// Deterministic seed generator for `dao-tao` (Trung tâm đào tạo).
// Guarantees: every class end_date > start_date, enrolled_count <= capacity matching actual students,
// tuition totals equal exact repeater sums minus scholarships, and every foreign key exists.
import type { PanelNotificationItem, RepeaterItem, SavedViewItem } from "@renderer/schema";
import {
  addDays,
  createRng,
  demoCode,
  demoEmail,
  demoPerson,
  demoPhone,
  vnd,
  workHoursIso,
} from "../../data";
import type { DemoSeedContext, DemoSeedData, DemoStoredRecord } from "../types";
import { TRAINING_CAMPUSES, TRAINING_PROGRAMS } from "./shared";

const ROOM_LIST = ["Phòng A101", "Phòng A102", "Phòng B201", "Phòng B202", "Phòng Thực hành 01", "Phòng Thực hành 02"] as const;
const SCHEDULE_PATTERNS = [
  "Thứ Hai, Thứ Tư, Thứ Sáu (18:30 - 20:30)",
  "Thứ Ba, Thứ Năm, Thứ Bảy (18:30 - 20:30)",
  "Thứ Bảy và Chủ Nhật (08:30 - 11:00)",
  "Thứ Hai, Thứ Tư, Thứ Sáu (14:00 - 16:00)",
  "Thứ Ba, Thứ Năm (08:30 - 10:30)",
] as const;

const DEGREES = [
  "Thạc sĩ Phương pháp giảng dạy",
  "Cử nhân Sư phạm loại Giỏi",
  "Kỹ sư Công nghệ thông tin",
  "Thạc sĩ Thiết kế truyền thông",
  "Chứng chỉ Giảng dạy quốc tế",
] as const;

const CLASS_TITLES_BY_PROGRAM: Record<string, readonly string[]> = {
  tieng_anh: ["Tiếng Anh giao tiếp nền tảng", "Tiếng Anh phản xạ công sở", "Tiếng Anh thuyết trình thực hành"],
  luyen_thi: ["Luyện thi chứng chỉ mục tiêu 6.5", "Luyện thi kỹ năng viết học thuật", "Luyện đề tăng tốc cuối khoá"],
  tin_hoc: ["Tin học bảng tính phân tích dữ liệu", "Soạn thảo văn bản và báo cáo chuẩn", "Tự động hoá nghiệp vụ văn phòng"],
  lap_trinh: ["Lập trình giao diện web hiện đại", "Xây dựng dịch vụ máy chủ thực tế", "Cơ sở dữ liệu và tối ưu truy vấn"],
  thiet_ke: ["Thiết kế nhận diện thương hiệu", "Bố cục ấn phẩm truyền thông số", "Minh hoạ kỹ thuật số ứng dụng"],
};

const DELIVERY_MODES = ["truc_tiep", "truc_tuyen", "ket_hop"] as const;
const SESSION_SLOTS = ["sang", "chieu", "toi"] as const;
const LEARNING_GOALS = ["giao_tiep", "thi_chung_chi", "chuyen_nghe", "nang_cao_nghiep_vu"] as const;
const STUDENT_TAGS = ["Học bổng đầu vào", "Ưu tiên ca tối", "Cần kèm bài tập", "Học viên cũ", "Đăng ký theo nhóm"] as const;

const ATTENDANCE_REMARKS = [
  "Chủ động phát biểu và hoàn thành tốt bài thực hành trên lớp.",
  "Tiếp thu nhanh phần kiến thức mới, cần ôn thêm bài nghe ở nhà.",
  "Đã nộp đầy đủ bài tập tuần trước, tham gia thảo luận nhóm tích cực.",
  "Đến muộn 10 phút do thời tiết, đã bổ sung đủ ghi chép bài giảng.",
  "Phụ huynh đã nhắn báo xin phép nghỉ vì có lịch thi ở trường.",
] as const;

export function seedDaoTao({ anchorDate }: DemoSeedContext): DemoSeedData {
  const rng = createRng("tinoleaf-demo-dao-tao-v1");

  // 1. Teachers (`giao-vien`, 18 records)
  const teachers: DemoStoredRecord[] = Array.from({ length: 18 }, (_, idx) => {
    const key = String(idx + 1);
    const person = demoPerson(rng, 100 + idx);
    const program = TRAINING_PROGRAMS[idx % TRAINING_PROGRAMS.length]!;
    const campus = TRAINING_CAMPUSES[idx % TRAINING_CAMPUSES.length]!.value;
    const years = 3 + ((idx * 2) % 14);
    const scheduleObj = {
      ca_uu_tien: idx % 2 === 0 ? "Buổi tối các ngày trong tuần" : "Cuối tuần và buổi chiều",
      so_lop_toi_da: 4,
      phong_quen_thuoc: ROOM_LIST[idx % ROOM_LIST.length],
    };
    return {
      _key: key,
      code: demoCode("GV", idx + 1, 3),
      full_name: person.fullName,
      specialty: program.value,
      degree: DEGREES[idx % DEGREES.length]!,
      campus,
      phone: demoPhone(100 + idx),
      email: demoEmail(`giao.vien.${person.fullName}`, idx + 1),
      hourly_rate: vnd(350 + (idx % 5) * 50),
      experience_years: years,
      active: idx !== 16,
      avatar: `/demo/media/avatar-${(idx % 6) + 1}.svg`,
      schedule_json: JSON.stringify(scheduleObj, null, 2),
      bio: `Phụ trách giảng dạy chương trình ${program.label.toLowerCase()} với ${years} năm kinh nghiệm đứng lớp.`,
    };
  });

  // 2. Classes (`lop-hoc`, 72 active + 2 soft-deleted = 74 records)
  const classes: DemoStoredRecord[] = Array.from({ length: 74 }, (_, idx) => {
    const key = String(idx + 1);
    const isTrashed = idx >= 72;
    const program = TRAINING_PROGRAMS[idx % TRAINING_PROGRAMS.length]!;
    const matchingTeachers = teachers.filter((t) => t.specialty === program.value && Boolean(t.active));
    const teacher = matchingTeachers[idx % matchingTeachers.length] ?? teachers[0]!;
    const campus = String(teacher.campus ?? "co-so-q3");
    const titles = CLASS_TITLES_BY_PROGRAM[program.value]!;
    const cohortNo = 10 + Math.floor(idx / 5);
    const name = `${titles[idx % titles.length]!} - Khoá ${cohortNo}`;

    // Distribute start dates across past 4 months, active now, and upcoming 3 weeks
    let startOffset: number;
    let status: string;
    if (idx < 14) {
      startOffset = rng.int(1, 21);
      status = "tuyen_sinh";
    } else if (idx < 46) {
      startOffset = -rng.int(5, 45);
      status = idx === 45 ? "tam_dung" : "dang_hoc";
    } else {
      startOffset = -rng.int(75, 140);
      status = "hoan_thanh";
    }
    const durationDays = program.weeks * 7;
    const startDate = addDays(anchorDate, startOffset);
    const endDate = addDays(startDate, durationDays);
    const deliveryMode = DELIVERY_MODES[idx % DELIVERY_MODES.length]!;
    const capacity = 16 + (idx % 3) * 4;

    return {
      _key: key,
      ...(isTrashed ? { _trashed: true } : {}),
      code: demoCode("LH", 101 + idx, 3),
      name,
      program: program.value,
      teacher_id: teacher._key,
      campus,
      delivery_mode: deliveryMode,
      meeting_link: deliveryMode === "truc_tiep" ? "" : `https://hoc.trungtam.example.com/phong-lh-${101 + idx}`,
      room: deliveryMode === "truc_tuyen" ? "Phòng học trực tuyến" : ROOM_LIST[idx % ROOM_LIST.length]!,
      schedule_text: SCHEDULE_PATTERNS[idx % SCHEDULE_PATTERNS.length]!,
      start_date: startDate,
      end_date: endDate,
      capacity,
      enrolled_count: 0, // Backfilled cleanly after students are seeded
      tuition_fee: vnd(program.defaultFeeK + (idx % 3) * 300),
      status,
      pause_reason: status === "tam_dung" ? "Tạm nghỉ hai tuần để bảo trì phòng máy thực hành." : "",
      syllabus_summary: `Gồm ${program.weeks} tuần học thực hành kèm đánh giá định kỳ giữa khoá và cuối khoá.`,
    };
  });

  const activeClasses = classes.filter((c) => !c._trashed);

  // 3. Students (`hoc-vien`, 96 records)
  const enrolledMap = new Map<string, number>();
  const students: DemoStoredRecord[] = Array.from({ length: 96 }, (_, idx) => {
    const key = String(idx + 1);
    const person = demoPerson(rng, 200 + idx);
    const guardian = demoPerson(rng, 500 + idx);
    // Pick a class that still has capacity
    let chosenClass = activeClasses[idx % activeClasses.length]!;
    for (let step = 0; step < activeClasses.length; step++) {
      const candidate = activeClasses[(idx + step) % activeClasses.length]!;
      const curCount = enrolledMap.get(candidate._key) ?? 0;
      if (curCount < Number(candidate.capacity ?? 20)) {
        chosenClass = candidate;
        break;
      }
    }
    enrolledMap.set(chosenClass._key, (enrolledMap.get(chosenClass._key) ?? 0) + 1);

    const birthYear = rng.int(1994, 2012);
    const birthMonth = String(rng.int(1, 12)).padStart(2, "0");
    const birthDay = String(rng.int(1, 28)).padStart(2, "0");
    const enrolledAt = addDays(String(chosenClass.start_date), -rng.int(2, 14));

    return {
      _key: key,
      code: demoCode("HV", 1001 + idx, 4),
      full_name: person.fullName,
      gender: person.gender,
      birth_date: `${birthYear}-${birthMonth}-${birthDay}`,
      phone: demoPhone(200 + idx),
      email: person.email,
      address: person.address,
      guardian_name: birthYear >= 2008 ? guardian.fullName : "",
      guardian_phone: birthYear >= 2008 ? demoPhone(500 + idx) : "",
      class_id: chosenClass._key,
      campus: String(chosenClass.campus ?? "co-so-q3"),
      enrolled_at: enrolledAt,
      goals: rng.pickMany(LEARNING_GOALS, rng.int(1, 2)),
      tags: rng.pickMany(STUDENT_TAGS, rng.int(1, 2)),
      attendance_rate: 84 + (idx % 16),
      tuition_status: idx % 11 === 0 ? "bao_luu" : idx % 4 === 0 ? "con_no" : "da_dong_du",
      study_notes: idx % 5 === 0 ? "Cần bổ sung thêm bài luyện nói cuối tuần để kịp tiến độ lớp." : "",
    };
  });

  // Backfill exact enrolled_count on classes (guaranteeing enrolled_count <= capacity)
  for (const cls of classes) {
    const count = enrolledMap.get(cls._key) ?? 0;
    cls.enrolled_count = Math.min(count, Number(cls.capacity ?? 20));
  }

  // 4. Tuition invoices (`hoc-phi`, 88 records, exact math: subtotal = sum(items), total = subtotal - discount, remaining = total - paid)
  const tuitionInvoices: DemoStoredRecord[] = Array.from({ length: 88 }, (_, idx) => {
    const key = String(idx + 1);
    const student = students[idx % students.length]!;
    const cls = classes.find((c) => c._key === student.class_id) ?? activeClasses[0]!;
    const baseFee = Number(cls.tuition_fee ?? vnd(4800));
    const materialFee = vnd(250 + (idx % 3) * 100);
    const items: RepeaterItem[] = [
      {
        item_id: `hp-${idx + 1}-1`,
        item_name: `Học phí trọn khoá (${String(cls.name)})`,
        quantity: 1,
        unit_price: baseFee,
      },
      {
        item_id: `hp-${idx + 1}-2`,
        item_name: "Bộ giáo trình và tài liệu thực hành",
        quantity: 1,
        unit_price: materialFee,
      },
    ];
    if (idx % 3 === 0) {
      items.push({
        item_id: `hp-${idx + 1}-3`,
        item_name: "Lệ phí kiểm tra đánh giá cuối khoá",
        quantity: 1,
        unit_price: vnd(300),
      });
    }
    const subtotal = items.reduce((s, it) => s + Number(it.quantity ?? 0) * Number(it.unit_price ?? 0), 0);
    const discountAmount = idx % 4 === 0 ? vnd(500) : 0;
    const totalAmount = Math.max(0, subtotal - discountAmount);

    const issueOffset = -rng.int(0, 56);
    const issuedAt = workHoursIso(anchorDate, issueOffset, 9 + (idx % 8), (idx % 2) * 30);
    const dueDate = addDays(anchorDate, issueOffset + 10);

    let paidAmount: number;
    let status: string;
    if (student.tuition_status === "da_dong_du" || idx % 5 !== 0) {
      paidAmount = totalAmount;
      status = "da_thu_du";
    } else if (idx % 10 === 0) {
      paidAmount = Math.round(totalAmount / 2 / 100_000) * 100_000;
      status = "thu_mot_phan";
    } else if (dueDate < anchorDate) {
      paidAmount = 0;
      status = "qua_han";
    } else {
      paidAmount = 0;
      status = "chua_thu";
    }
    const remainingAmount = Math.max(0, totalAmount - paidAmount);

    return {
      _key: key,
      code: demoCode("HP", 202600 + idx + 1, 6),
      student_id: student._key,
      class_id: cls._key,
      campus: String(cls.campus ?? "co-so-q3"),
      issued_at: issuedAt,
      due_date: dueDate,
      payment_method: idx % 3 === 0 ? "tien_mat" : idx % 3 === 1 ? "chuyen_khoan" : "the",
      items,
      subtotal,
      discount_amount: discountAmount,
      total_amount: totalAmount,
      paid_amount: paidAmount,
      remaining_amount: remainingAmount,
      status,
      notes: discountAmount > 0 ? "Áp dụng mức học bổng khuyến học cho học viên đăng ký sớm." : "Thu theo biểu phí niêm yết của trung tâm.",
    };
  });

  // Sync student tuition_status from actual invoice remaining balance
  const studentDebt = new Map<string, number>();
  for (const inv of tuitionInvoices) {
    const sid = String(inv.student_id);
    studentDebt.set(sid, (studentDebt.get(sid) ?? 0) + Number(inv.remaining_amount ?? 0));
  }
  for (const st of students) {
    if (st.tuition_status !== "bao_luu") {
      st.tuition_status = (studentDebt.get(st._key) ?? 0) > 0 ? "con_no" : "da_dong_du";
    }
  }

  // 5. Attendance (`diem-danh`, 110 records, including 18 records on anchorDate for "Lịch dạy hôm nay")
  const ongoingClasses = activeClasses.filter((c) => c.status === "dang_hoc");
  const attendance: DemoStoredRecord[] = Array.from({ length: 110 }, (_, idx) => {
    const key = String(idx + 1);
    const student = students[idx % students.length]!;
    const cls = classes.find((c) => c._key === student.class_id) ?? ongoingClasses[idx % ongoingClasses.length] ?? activeClasses[0]!;
    const dayOffset = idx < 18 ? 0 : -rng.int(1, 35);
    const sessionDate = addDays(anchorDate, dayOffset);
    const slot = SESSION_SLOTS[idx % SESSION_SLOTS.length]!;

    let status: string;
    if (idx % 13 === 0) status = "vang_khong_phep";
    else if (idx % 9 === 0) status = "vang_co_phep";
    else if (idx % 7 === 0) status = "di_muon";
    else status = "co_mat";

    return {
      _key: key,
      code: demoCode("DD", 4001 + idx, 4),
      class_id: cls._key,
      student_id: student._key,
      teacher_id: String(cls.teacher_id),
      campus: String(cls.campus ?? "co-so-q3"),
      session_date: sessionDate,
      session_slot: slot,
      status,
      homework_done: status === "co_mat" || status === "di_muon" ? idx % 4 !== 0 : false,
      remark: ATTENDANCE_REMARKS[idx % ATTENDANCE_REMARKS.length]!,
    };
  });

  const notifications: PanelNotificationItem[] = [
    {
      id: "notif-dt-1",
      status: "info",
      title: "Có 18 lượt học viên trong lịch dạy hôm nay",
      body: "Bộ phận giáo vụ kiểm tra phòng học và đường dẫn trực tuyến trước giờ vào lớp 15 phút.",
      href: "/demo/dao-tao/lich-day-hom-nay",
      read: false,
      created_at: workHoursIso(anchorDate, 0, 8, 10),
    },
    {
      id: "notif-dt-2",
      status: "warning",
      title: "Một số phiếu học phí sắp đến hạn thanh toán",
      body: "Kiểm tra danh sách công nợ học phí để nhắc lịch đóng trước khi bước vào kỳ thi giữa khoá.",
      href: "/demo/dao-tao/hoc-phi?tab=con-cong-no",
      read: false,
      created_at: workHoursIso(anchorDate, 0, 9, 25),
    },
    {
      id: "notif-dt-3",
      status: "success",
      title: "Đã hoàn tất phân công giáo viên cho khoá khai giảng mới",
      body: "Toàn bộ các lớp tuyển sinh tuần tới đã đủ sĩ số mở lớp và cố định phòng học.",
      href: "/demo/dao-tao/lop-hoc?tab=tuyen-sinh",
      read: true,
      created_at: workHoursIso(addDays(anchorDate, -1), 0, 16, 40),
    },
  ];

  const savedViews: Record<string, SavedViewItem[]> = {
    "lop-hoc": [
      {
        id: "sv-dt-1",
        name: "Lớp lập trình đang tuyển sinh",
        is_shared: true,
        can_manage: true,
        state: {
          tab: "tuyen-sinh",
          filters: { program: "lap_trinh" },
        },
      },
    ],
  };

  return {
    records: {
      "lop-hoc": classes,
      "hoc-vien": students,
      "giao-vien": teachers,
      "hoc-phi": tuitionInvoices,
      "diem-danh": attendance,
    },
    notifications,
    savedViews,
    customForms: {
      "lich-day-hom-nay/nhat-ky-giao-vu": {
        coordinator_name: "Phạm Thu Hà",
        shift: "toi",
        rooms_ready: true,
        daily_note: "Phòng thực hành 01 đã cập nhật bộ đề luyện tập mới; cần liên hệ phụ huynh hai học viên vắng không phép ca chiều.",
      },
    },
  };
}
