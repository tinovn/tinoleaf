// Deterministic seed generator for `nhan-su` (Nhân sự).
// Guarantees internal consistency:
// - Department `headcount` equals exact active employee count in that department.
// - Leave `end_date >= start_date` and `days_count = diffDays(start_date, end_date) + 1`.
// - Payroll `gross_salary = base_salary + allowance + overtime_pay + bonus`,
//   `total_deduction = social_insurance + income_tax + penalty_deduction`,
//   and `net_salary = gross_salary - total_deduction`.
import type { PanelNotificationItem, SavedViewItem } from "@renderer/schema";
import {
  addDays,
  createRng,
  demoCode,
  demoEmail,
  demoPerson,
  demoPhone,
  diffDays,
  roundVnd,
  vnd,
  workHoursIso,
} from "../../data";
import type { DemoSeedContext, DemoSeedData, DemoStoredRecord } from "../types";

const DEPARTMENT_TEMPLATES: ReadonlyArray<{
  readonly name: string;
  readonly branch: string;
  readonly budgetK: number;
  readonly roles: readonly string[];
}> = [
  {
    name: "Kỹ thuật phần mềm",
    branch: "vp-hcm",
    budgetK: 420_000,
    roles: ["Kỹ sư phát triển hệ thống", "Kỹ sư giao diện người dùng", "Kiểm thử phần mềm", "Trưởng nhóm kỹ thuật"],
  },
  {
    name: "Sản phẩm và thiết kế",
    branch: "vp-hcm",
    budgetK: 260_000,
    roles: ["Chuyên viên phân tích nghiệp vụ", "Thiết kế trải nghiệm người dùng", "Quản lý sản phẩm"],
  },
  {
    name: "Kinh doanh doanh nghiệp",
    branch: "vp-hcm",
    budgetK: 310_000,
    roles: ["Chuyên viên tư vấn khách hàng", "Quản lý tài khoản trọng điểm", "Điều phối bán hàng"],
  },
  {
    name: "Chăm sóc khách hàng",
    branch: "vp-hn",
    budgetK: 195_000,
    roles: ["Chuyên viên hỗ trợ kỹ thuật", "Chuyên viên chăm sóc khách hàng", "Trưởng ca hỗ trợ"],
  },
  {
    name: "Tiếp thị và truyền thông",
    branch: "vp-hcm",
    budgetK: 215_000,
    roles: ["Chuyên viên nội dung số", "Chuyên viên quảng cáo hiệu suất", "Thiết kế đồ hoạ"],
  },
  {
    name: "Tài chính kế toán",
    branch: "vp-hn",
    budgetK: 185_000,
    roles: ["Kế toán tổng hợp", "Kế toán công nợ", "Chuyên viên phân tích tài chính"],
  },
  {
    name: "Hành chính nhân sự",
    branch: "vp-hcm",
    budgetK: 165_000,
    roles: ["Chuyên viên tuyển dụng", "Chuyên viên tiền lương và phúc lợi", "Chuyên viên hành chính"],
  },
  {
    name: "Vận hành hạ tầng",
    branch: "vp-dn",
    budgetK: 230_000,
    roles: ["Kỹ sư vận hành máy chủ", "Chuyên viên an toàn thông tin", "Kỹ sư giám sát hệ thống"],
  },
  {
    name: "Pháp chế và tuân thủ",
    branch: "vp-hn",
    budgetK: 145_000,
    roles: ["Chuyên viên pháp chế hợp đồng", "Chuyên viên kiểm soát nội bộ"],
  },
  {
    name: "Đào tạo và chất lượng",
    branch: "vp-dn",
    budgetK: 140_000,
    roles: ["Chuyên viên đào tạo nội bộ", "Chuyên viên đảm bảo chất lượng"],
  },
];

const SKILL_POOL = [
  "Quản lý dự án",
  "Giao tiếp khách hàng",
  "Phân tích dữ liệu",
  "Tiếng Anh thương mại",
  "Đào tạo đội ngũ",
  "Lập kế hoạch vận hành",
  "Kiểm soát chất lượng",
  "Nghiệp vụ kế toán",
] as const;

const LEAVE_REASONS = [
  "Sắp xếp việc gia đình theo kế hoạch cá nhân, đã bàn giao đầu việc trong nhóm.",
  "Khám sức khoẻ định kỳ và nghỉ ngơi theo chỉ định bác sĩ.",
  "Nghỉ phép năm cùng gia đình trong hai ngày cuối tuần liền kề.",
  "Tham dự buổi làm việc trực tiếp tại văn phòng đối tác khu vực miền Trung.",
  "Hỗ trợ người thân làm thủ tục hành chính tại địa phương.",
] as const;

const CANDIDATE_NOTES = [
  "Kinh nghiệm triển khai dự án quy mô vừa, tư duy hệ thống rõ ràng.",
  "Giao tiếp tự tin, có thể nhận việc sau hai tuần thông báo.",
  "Đã hoàn thành bài kiểm tra chuyên môn với điểm đánh giá khá tốt.",
  "Phù hợp văn hoá làm việc nhóm, cần trao đổi thêm về lộ trình phát triển.",
] as const;

function yearMonthFromDate(dateStr: string): string {
  return dateStr.slice(0, 7);
}

export function seedNhanSu({ anchorDate }: DemoSeedContext): DemoSeedData {
  const rng = createRng("tinoleaf-demo-nhan-su-v1");

  // 1. Departments (`phong-ban`, 10 records, reorderable)
  const departments: DemoStoredRecord[] = DEPARTMENT_TEMPLATES.map((tpl, idx) => {
    const head = demoPerson(rng, 100 + idx);
    return {
      _key: String(idx + 1),
      _order: idx + 1,
      code: demoCode("PB", idx + 1, 2),
      name: tpl.name,
      branch: tpl.branch,
      head_name: head.fullName,
      head_email: demoEmail(`truong.phong.${idx + 1}`),
      headcount: 0,
      monthly_budget: vnd(tpl.budgetK),
      active: true,
      description: `Phụ trách chuyên môn mảng ${tpl.name.toLowerCase()} và phối hợp liên phòng ban.`,
    };
  });

  // 2. Employees (`nhan-vien`, 84 active + 3 soft-deleted = 87 records)
  // Weighted department assignment for realistic org pyramid instead of flat equal counts.
  const deptWeightOrder = [0, 0, 0, 0, 0, 2, 2, 2, 2, 3, 3, 3, 1, 1, 1, 4, 4, 5, 5, 7, 7, 6, 8, 9] as const;
  const employees: DemoStoredRecord[] = [];
  for (let i = 0; i < 87; i++) {
    const key = String(i + 1);
    const isTrashed = i >= 84;
    const person = demoPerson(rng, 200 + i);
    const deptIdx = deptWeightOrder[i % deptWeightOrder.length]!;
    const dept = departments[deptIdx]!;
    const tpl = DEPARTMENT_TEMPLATES[deptIdx]!;
    const jobTitle = tpl.roles[i % tpl.roles.length]!;
    const joinOffset = -rng.int(18, 1250);
    const joinDate = addDays(anchorDate, joinOffset);

    let contractType: string;
    let status: string;
    if (i < 11) {
      contractType = "thu_viec";
      status = "dang_lam";
    } else if (i >= 78 && i < 84) {
      contractType = "chinh_thuc";
      status = "nghi_viec";
    } else if (i === 75 || i === 76) {
      contractType = "chinh_thuc";
      status = "thai_san";
    } else if (i === 77) {
      contractType = "chinh_thuc";
      status = "tam_nghi";
    } else if (i % 13 === 0) {
      contractType = "cong_tac_vien";
      status = "dang_lam";
    } else {
      contractType = "chinh_thuc";
      status = "dang_lam";
    }

    const baseSalaryK =
      contractType === "thu_viec"
        ? rng.int(11_000, 18_000)
        : contractType === "cong_tac_vien"
          ? rng.int(9_000, 15_000)
          : rng.int(15_000, 38_000);
    const baseSalary = roundVnd(vnd(baseSalaryK), 500_000);
    const probationEnd = contractType === "thu_viec" ? addDays(joinDate, 60) : null;

    employees.push({
      _key: key,
      ...(isTrashed ? { _trashed: true } : {}),
      code: demoCode("NV", 1001 + i, 4),
      display_title: `${demoCode("NV", 1001 + i, 4)} · ${person.fullName}`,
      full_name: person.fullName,
      gender: person.gender,
      department_id: dept._key,
      branch: String(dept.branch),
      job_title: jobTitle,
      phone: demoPhone(200 + i),
      email: person.email,
      address: person.address,
      join_date: joinDate,
      contract_type: contractType,
      probation_end_date: probationEnd,
      base_salary: baseSalary,
      annual_leave_balance: status === "nghi_viec" ? 0 : rng.int(2, 12),
      status,
      leave_reason: status === "nghi_viec" ? "Hoàn tất bàn giao và chấm dứt hợp đồng theo nguyện vọng cá nhân." : "",
      avatar: `/demo/media/avatar-${(i % 6) + 1}.svg`,
      skills: rng.pickMany(SKILL_POOL, rng.int(2, 3)),
      notes: i % 5 === 0 ? "Nhân sự nòng cốt tham gia hướng dẫn hội nhập cho thành viên mới." : "",
    });
  }

  // Synchronize department headcount to match exact active working employees.
  for (const dept of departments) {
    dept.headcount = employees.filter(
      (e) => !e._trashed && e.department_id === dept._key && e.status !== "nghi_viec",
    ).length;
  }

  const activeEmployees = employees.filter((e) => !e._trashed && e.status === "dang_lam");

  // 3. Attendance (`cham-cong`, 240 records evenly spread over 96 days so 7d/30d/90d comparisons stay realistic with no last-day spike)
  const attendance: DemoStoredRecord[] = [];
  for (let i = 0; i < 240; i++) {
    const emp = activeEmployees[(i * 3) % activeEmployees.length]!;
    const dayOffset = -(i % 96);
    const workDate = addDays(anchorDate, dayOffset);

    let status: string;
    let checkIn: string;
    let checkOut: string;
    let workHours: number;
    let lateMinutes: number;

    // Slight natural improvement in recent 30 days (~84% on-time vs ~78% earlier) for credible positive delta.
    const isRecent = dayOffset >= -29;
    const lateMod = isRecent ? 7 : 5;

    if (i % 16 === 0) {
      status = "nghi_phep";
      checkIn = "--:--";
      checkOut = "--:--";
      workHours = 0;
      lateMinutes = 0;
    } else if (i % 13 === 0) {
      status = "cong_tac";
      checkIn = "08:00";
      checkOut = "17:30";
      workHours = 8;
      lateMinutes = 0;
    } else if (i % lateMod === 0) {
      status = "di_muon";
      lateMinutes = rng.pick([12, 18, 25, 32, 40]);
      const mins = 30 + lateMinutes;
      const inH = 8 + Math.floor(mins / 60);
      const inM = mins % 60;
      checkIn = `${String(inH).padStart(2, "0")}:${String(inM).padStart(2, "0")}`;
      checkOut = "17:45";
      workHours = Number((8 - lateMinutes / 60).toFixed(1));
    } else {
      status = "dung_gio";
      const inM = rng.int(0, 24);
      const outM = rng.int(30, 55);
      checkIn = `08:${String(inM).padStart(2, "0")}`;
      checkOut = `17:${String(outM).padStart(2, "0")}`;
      workHours = 8;
      lateMinutes = 0;
    }

    const code = demoCode("CC", 4001 + i, 4);
    attendance.push({
      _key: String(i + 1),
      code,
      display_title: `${code} · ${String(emp.full_name)}`,
      employee_id: emp._key,
      department_id: String(emp.department_id),
      branch: String(emp.branch),
      work_date: workDate,
      check_in_time: checkIn,
      check_out_time: checkOut,
      work_hours: workHours,
      late_minutes: lateMinutes,
      status,
      note: status === "di_muon" ? "Đã báo trước với quản lý trực tiếp do kẹt xe buổi sáng." : "",
    });
  }

  // 4. Leave requests (`nghi-phep`, 60 records spread evenly over -90..+12 days; 8 pending for "Việc cần duyệt")
  const leaveTypes = ["phep_nam", "nghi_om", "viec_rieng", "cong_tac"] as const;
  const leaveRequests: DemoStoredRecord[] = Array.from({ length: 60 }, (_, idx) => {
    const emp = activeEmployees[(idx * 5) % activeEmployees.length]!;
    const isPending = idx < 8;
    const startOffset = isPending ? rng.int(1, 12) : -Math.round(((idx - 8) / 51) * 90);
    const spanDays = rng.int(0, 2);
    const startDate = addDays(anchorDate, startOffset);
    const endDate = addDays(startDate, spanDays);
    const daysCount = diffDays(startDate, endDate) + 1;
    const status = isPending ? "cho_duyet" : idx % 9 === 0 ? "tu_choi" : idx % 17 === 0 ? "da_huy" : "da_duyet";
    const code = demoCode("NP", 2001 + idx, 4);
    return {
      _key: String(idx + 1),
      code,
      display_title: `${code} · ${String(emp.full_name)}`,
      employee_id: emp._key,
      department_id: String(emp.department_id),
      branch: String(emp.branch),
      leave_type: leaveTypes[idx % leaveTypes.length]!,
      start_date: startDate,
      end_date: endDate,
      days_count: daysCount,
      status,
      reason: LEAVE_REASONS[idx % LEAVE_REASONS.length]!,
      approver_note:
        status === "tu_choi"
          ? "Trùng lịch cao điểm bàn giao dự án, đề nghị dời sang tuần sau."
          : status === "da_duyet"
            ? "Đã phê duyệt và cập nhật lên lịch trực của phòng."
            : "",
    };
  });

  // 5. Payroll (`bang-luong`, 90 records across 3 monthly cycles x 30 employees; exact net = gross - deductions!)
  const cycleDates = [anchorDate, addDays(anchorDate, -30), addDays(anchorDate, -60)] as const;
  const payrolls: DemoStoredRecord[] = [];
  for (let cycle = 0; cycle < 3; cycle++) {
    const isCurrent = cycle === 0;
    const periodDate = cycleDates[cycle]!;
    const periodLabel = yearMonthFromDate(periodDate);

    for (let j = 0; j < 30; j++) {
      const idx = cycle * 30 + j;
      const emp = activeEmployees[(j * 2) % activeEmployees.length]!;
      const baseSalary = Number(emp.base_salary ?? vnd(18_000));
      const allowance = roundVnd(vnd(rng.int(1_200, 3_000)), 100_000);
      const overtimePay = j % 3 === 0 ? roundVnd(vnd(rng.int(600, 2_200)), 100_000) : 0;
      const bonus = j % 4 === 0 ? roundVnd(vnd(rng.int(1_000, 3_600)), 200_000) : 0;
      const grossSalary = baseSalary + allowance + overtimePay + bonus;

      const socialInsurance = roundVnd(baseSalary * 0.105, 10_000);
      const taxableExcess = Math.max(0, grossSalary - socialInsurance - 11_000_000);
      const incomeTax = roundVnd(taxableExcess * 0.08, 10_000);
      const penaltyDeduction = j % 7 === 0 ? vnd(200) : 0;
      const totalDeduction = socialInsurance + incomeTax + penaltyDeduction;
      const netSalary = grossSalary - totalDeduction;

      const status = isCurrent ? (j < 6 ? "cho_duyet" : j < 9 ? "ban_nhap" : "da_chi_tra") : "da_chi_tra";
      const payDate = addDays(periodDate, -(j % 28));
      const code = demoCode("BL", 5001 + idx, 4);

      payrolls.push({
        _key: String(idx + 1),
        code,
        display_title: `${code} · ${String(emp.full_name)}`,
        payroll_month: periodLabel,
        pay_date: payDate,
        employee_id: emp._key,
        department_id: String(emp.department_id),
        branch: String(emp.branch),
        work_days: j % 6 === 0 ? 21 : 22,
        base_salary: baseSalary,
        allowance,
        overtime_pay: overtimePay,
        bonus,
        gross_salary: grossSalary,
        social_insurance: socialInsurance,
        income_tax: incomeTax,
        penalty_deduction: penaltyDeduction,
        total_deduction: totalDeduction,
        net_salary: netSalary,
        status,
        payment_note:
          status === "da_chi_tra"
            ? `Đã chuyển khoản kỳ lương ${periodLabel} theo bảng kê nội bộ.`
            : "Đang rà soát ngày công và phụ cấp trước khi duyệt chi.",
      });
    }
  }

  // 6. Candidates (`ung-vien`, 36 records)
  const stages = [
    "ho_so_moi",
    "phong_van_vong_1",
    "phong_van_chuyen_mon",
    "de_nghi_nhan_viec",
    "da_nhan_viec",
    "tu_choi",
  ] as const;
  const sources = ["gioi_thieu", "cong_viec_lam", "truc_tiep"] as const;

  const candidates: DemoStoredRecord[] = Array.from({ length: 36 }, (_, idx) => {
    const person = demoPerson(rng, 500 + idx);
    const deptIdx = idx % departments.length;
    const dept = departments[deptIdx]!;
    const tpl = DEPARTMENT_TEMPLATES[deptIdx]!;
    const position = tpl.roles[idx % tpl.roles.length]!;
    const appliedDate = addDays(anchorDate, -rng.int(1, 45));
    const expectedSalary = roundVnd(vnd(rng.int(14_000, 34_000)), 500_000);
    const stage = idx < 5 ? "de_nghi_nhan_viec" : stages[idx % stages.length]!;
    return {
      _key: String(idx + 1),
      code: demoCode("UV", 601 + idx, 3),
      full_name: person.fullName,
      position,
      department_id: dept._key,
      branch: String(dept.branch),
      phone: demoPhone(500 + idx),
      email: person.email,
      source: sources[idx % sources.length]!,
      experience_years: rng.int(1, 9),
      expected_salary: expectedSalary,
      applied_date: appliedDate,
      stage,
      notes: CANDIDATE_NOTES[idx % CANDIDATE_NOTES.length]!,
    };
  });

  const notifications: PanelNotificationItem[] = [
    {
      id: "notif-hr-1",
      status: "warning",
      title: "Có 10 đơn nghỉ phép đang chờ phê duyệt",
      body: "Kiểm tra lịch thay thế công việc và duyệt đơn nghỉ trước 17 giờ hôm nay.",
      href: "/demo/nhan-su/viec-can-duyet",
      read: false,
      created_at: workHoursIso(anchorDate, 0, 8, 30),
    },
    {
      id: "notif-hr-2",
      status: "info",
      title: "8 bảng lương kỳ hiện tại chờ duyệt chi",
      body: "Phòng tài chính và nhân sự đã hoàn tất đối chiếu công và khoản khấu trừ.",
      href: "/demo/nhan-su/bang-luong?tab=cho-duyet",
      read: false,
      created_at: workHoursIso(anchorDate, 0, 9, 45),
    },
    {
      id: "notif-hr-3",
      status: "success",
      title: "5 ứng viên đang ở bước đề nghị nhận việc",
      body: "Theo dõi phản hồi thư mời nhận việc và chuẩn bị lịch hội nhập nhân sự mới.",
      href: "/demo/nhan-su/ung-vien",
      read: true,
      created_at: workHoursIso(addDays(anchorDate, -1), 0, 16, 15),
    },
  ];

  const savedViews: Record<string, SavedViewItem[]> = {
    "nhan-vien": [
      {
        id: "sv-hr-1",
        name: "Nhân sự đang thử việc cần đánh giá",
        is_shared: true,
        can_manage: true,
        state: {
          tab: "thu-viec",
          filters: { status: "dang_lam" },
        },
      },
    ],
  };

  return {
    records: {
      "nhan-vien": employees,
      "phong-ban": departments,
      "cham-cong": attendance,
      "nghi-phep": leaveRequests,
      "bang-luong": payrolls,
      "ung-vien": candidates,
    },
    notifications,
    savedViews,
    customForms: {
      "viec-can-duyet/chot-ky-nhan-su": {
        reviewer_name: "Lê Phương Thảo",
        payroll_locked: false,
        cycle_priority: "uu_tien_luong",
        summary_note: "Hoàn tất duyệt toàn bộ đơn nghỉ phép tồn đọng trước khi khoá bảng công và chuyển chi lương.",
      },
    },
  };
}
